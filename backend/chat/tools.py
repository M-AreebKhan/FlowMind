"""The study coach's tool.

Every result is JSON, {"success": true, ...} or {"success": false, "error": "..."}, and every error says what to do
next, so the model can recover (ask the student which topic they mean) instead of apologising and giving up.

Rules that matter are enforced here, not only asked for in the prompt: a rule the model is merely told to follow
is one it sometimes won't, and the result looks decided either way.
"""

import json
import logging
from typing import Annotated, Any, Literal

from agents import RunContextWrapper, function_tool
from pydantic import Field

from chat.context import ChatContext

log = logging.getLogger("flowmind.chat")

STATUS_WORDS = {"Pending": "not started", "In Progress": "studying", "Completed": "done"}


def _result(**fields: Any) -> str:
    return json.dumps(fields, ensure_ascii=False)


@function_tool(name_override="set_topic_status")
def set_topic_status(
    ctx: RunContextWrapper[ChatContext],
    topic_id: Annotated[int, Field(description="The topic's id, from the topics list (the number after #)")],
    status: Annotated[
        Literal["In Progress", "Completed", "Pending"],
        Field(description="'In Progress' = started studying, 'Completed' = finished, 'Pending' = not started"),
    ],
) -> str:
    """Marks one of the student's topics as started, finished or not started. Call once, when the student says so."""
    chat = ctx.context

    # Checked against the real topics, not the model's memory: an id it imagined must not change anything.
    known = {topic["id"]: topic for topic in chat.topics}
    topic = known.get(topic_id)
    if topic is None:
        return _result(
            success=False,
            error=f"There is no topic #{topic_id}. Use an id from the topics list, or ask the student which topic.",
        )
    if topic["status"] == status:
        return _result(success=True, unchanged=True, next_step=f"'{topic['title']}' is already {STATUS_WORDS[status]}.")

    from main import Task  # local import: main.py imports this package

    try:
        with chat.open_session() as session:
            row = session.get(Task, topic_id)
            if row is None:
                return _result(success=False, error="That topic was just deleted. Tell the student it no longer exists.")
            row.status = status
            session.commit()
    except Exception:
        log.exception("chat could not update topic %s", topic_id)
        return _result(
            success=False,
            error="The database didn't respond. Apologise briefly and ask the student to change it on the Topics page.",
        )

    chat.record_activity(f"Status changed to {status}", topic_id, topic["title"])
    topic["status"] = status
    chat.actions.append(f"topic_{topic_id}_{status.lower().replace(' ', '_')}")
    return _result(
        success=True,
        topic=topic["title"],
        now=STATUS_WORDS[status],
        next_step="Confirm the change in one short sentence, then suggest what to study next from the plan.",
    )
