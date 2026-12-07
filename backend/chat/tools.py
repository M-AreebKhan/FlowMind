"""The study coach's tool: set_assignment_status.

Every result is JSON, {"success": true, ...} or {"success": false, "error": "..."}, and every error says what to do
next, so the model can recover (ask the student which assignment they mean) instead of apologising and giving up.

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

STATUS_WORDS = {"Pending": "to do", "In Progress": "in progress", "Completed": "submitted"}


def _result(**fields: Any) -> str:
    return json.dumps(fields, ensure_ascii=False)


@function_tool(name_override="set_assignment_status")
def set_assignment_status(
    ctx: RunContextWrapper[ChatContext],
    assignment_id: Annotated[int, Field(description="The assignment's id, from the assignments list (the number after #)")],
    status: Annotated[
        Literal["In Progress", "Completed", "Pending"],
        Field(description="'In Progress' = started, 'Completed' = submitted, 'Pending' = not started"),
    ],
) -> str:
    """Marks one of the student's assignments as started, submitted or not started. Call once, when the student says so."""
    chat = ctx.context

    # Checked against the real assignments, not the model's memory: an id it imagined must not change anything.
    known = {item["id"]: item for item in chat.topics}
    topic = known.get(assignment_id)
    if topic is None:
        return _result(
            success=False,
            error=f"There is no assignment #{assignment_id}. Use an id from the list, or ask the student which one.",
        )
    if topic["status"] == status:
        return _result(success=True, unchanged=True, next_step=f"'{topic['title']}' is already {STATUS_WORDS[status]}.")

    from database import Task

    try:
        with chat.open_session() as session:
            row = session.get(Task, assignment_id)
            if row is None:
                return _result(success=False, error="That assignment was just deleted. Tell the student it no longer exists.")
            row.status = status
            session.commit()
    except Exception:
        log.exception("chat could not update assignment %s", assignment_id)
        return _result(
            success=False,
            error="The database didn't respond. Apologise briefly and ask the student to change it on the Assignments page.",
        )

    chat.record_activity(f"Status changed to {status}", assignment_id, topic["title"])
    topic["status"] = status
    chat.actions.append(f"assignment_{assignment_id}_{status.lower().replace(' ', '_')}")
    return _result(
        success=True,
        assignment=topic["title"],
        now=STATUS_WORDS[status],
        next_step="Confirm the change in one short sentence, then suggest what to work on next from the plan.",
    )
