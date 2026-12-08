"""The study coach: one agent that answers the student and holds one tool (set_assignment_status).

    Student ──message──▶ Study coach ──(optional)──▶ set_assignment_status ──▶ database + activity list

The instructions are rebuilt for every reply from the context (the student's assignments, folders and the plan from the DSA
engine), so the coach always sees the current data.
"""

from agents import Agent, Model

from chat.config import get_settings
from chat.context import ChatContext
from chat.guardrails import input_check
from chat.prompts import coach_prompt
from chat.tools import set_assignment_status

# Bounds one reply. The expected path is one or two model calls (maybe a tool call, then the answer); the ceiling
# is there to stop a runaway loop, not to pace a healthy run.
MAX_AGENT_TURNS = 6


def build_coach(model: str | Model | None = None) -> Agent[ChatContext]:
    """The coach on OPENAI_MODEL, or a scripted model in tests."""
    return Agent[ChatContext](
        name="Study coach",
        instructions=lambda ctx, agent: coach_prompt(
            ctx.context.topics, ctx.context.plan, ctx.context.plan_problem, ctx.context.folders
        ),
        model=model or get_settings().openai_model,
        tools=[set_assignment_status],
        input_guardrails=[input_check],
    )
