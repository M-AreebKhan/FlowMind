"""Running one chat turn through the study coach and turning it into events for the website.

Events (each becomes one Server-Sent Event):
  start   {}                               the reply is starting
  delta   {"text"}                         the next piece of the reply, as the model writes it
  replace {"text", "reason"}               a guardrail stopped the message: show this instead
  done    {"actions", "changed"}           the reply is complete; changed = an assignment was updated (reload the data)
  error   {"text"}                         something failed: show this

Memory: the website sends the recent messages with every request (the backend stores no chat history). That keeps
the backend stateless, which suits Vercel's serverless functions, and needs no extra database tables.
"""

import asyncio
import logging
from collections.abc import AsyncIterator, Callable
from typing import Any

from agents import InputGuardrailTripwireTriggered, RunConfig, Runner
from openai.types.responses import ResponseTextDeltaEvent

from algorithms import CircularDependencyError, smart_schedule
from chat.coach import MAX_AGENT_TURNS
from chat.config import get_settings
from chat.context import ChatContext
from chat.retry import ATTEMPTS, is_rate_limited, wait_before_retry

log = logging.getLogger("flowmind.chat")

Event = tuple[str, dict[str, Any]]


def safe_reply(reason: str) -> str:
    if reason in ("instructions", "links"):
        return "I can only help with your studies and your FlowMind plan. What would you like to know?"
    return "Sorry, I can't reply right now. Please try again in a minute."


def study_plan(topics: list[dict[str, Any]], dependencies: list[dict[str, int]]) -> tuple[dict[str, Any] | None, str]:
    """The plan for the open topics (DSA engine), or (None, why not)."""
    open_topics = [t for t in topics if t["status"] != "Completed"]
    open_ids = {t["id"] for t in open_topics}
    edges = [d for d in dependencies if d["before"] in open_ids and d["after"] in open_ids]
    if not open_topics:
        return None, "there are no open assignments"
    try:
        return smart_schedule(open_topics, edges), ""
    except CircularDependencyError as error:
        names = {t["id"]: t["title"] for t in open_topics}
        stuck = ", ".join(names.get(i, f"#{i}") for i in error.blocked_task_ids)
        return None, f"the prerequisites contain a loop ({stuck}), so no order is possible until it is fixed"
    except ValueError as error:
        return None, str(error)


async def run_turn(
    coach: Any,
    messages: list[dict[str, str]],
    *,
    topics: list[dict[str, Any]],
    dependencies: list[dict[str, int]],
    open_session: Callable[[], Any],
    record_activity: Callable[[str, int, str], None],
    folders: list[str] | None = None,
) -> AsyncIterator[Event]:
    """`messages` is the conversation so far, oldest first, ending with the student's new message."""
    settings = get_settings()
    plan, problem = study_plan(topics, dependencies)
    context = ChatContext(
        open_session=open_session,
        record_activity=record_activity,
        topics=topics,
        plan=plan,
        plan_problem=problem,
        folders=folders or [],
    )
    history = messages[-settings.chat_history_items :]
    run_input: list[Any] = [{"role": m["role"], "content": m["content"]} for m in history]
    run_config = RunConfig(
        workflow_name="FlowMind study coach",
        tracing_disabled=not settings.chat_tracing,
        trace_include_sensitive_data=False,
    )
    yield "start", {}

    outcome = "answered"
    try:
        for attempt in range(1, ATTEMPTS + 1):
            shown_anything = False
            try:
                result = Runner.run_streamed(
                    coach,
                    run_input,
                    context=context,
                    max_turns=MAX_AGENT_TURNS,
                    run_config=run_config,
                )
                async for event in result.stream_events():
                    if event.type == "raw_response_event" and isinstance(event.data, ResponseTextDeltaEvent):
                        if event.data.delta:
                            shown_anything = True
                            yield "delta", {"text": event.data.delta}
                break
            except InputGuardrailTripwireTriggered:
                raise
            except Exception as exc:
                # Only a rate limit is worth another go, and only while the student hasn't seen any words yet.
                if shown_anything or attempt == ATTEMPTS or not is_rate_limited(exc):
                    raise
                wait = wait_before_retry(exc, attempt)
                log.warning("chat rate limited (attempt %s); retrying in %.1fs", attempt, wait)
                await asyncio.sleep(wait)
    except InputGuardrailTripwireTriggered as exc:
        outcome = "guarded"
        reason = (exc.guardrail_result.output.output_info or {}).get("reason", "instructions")
        yield "replace", {"text": safe_reply(reason), "reason": reason}
    except Exception:
        outcome = "failed"
        log.exception("chat turn failed")
        yield "error", {"text": safe_reply("error")}

    if outcome != "failed":
        yield "done", {"actions": context.actions, "changed": bool(context.actions)}
