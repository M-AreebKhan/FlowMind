"""What the study coach's tools can reach during one reply. This object stays on the server; the model never sees it
(it sees the assignments and the plan only through its instructions, see prompts.py)."""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session


@dataclass
class ChatContext:
    # `with ctx.open_session() as session:` gives a database session (the app's SessionLocal).
    open_session: Callable[[], Session]
    # Called after a tool changes an assignment, so the change also lands in the activity linked list (main.py).
    record_activity: Callable[[str, int, str], None]
    # Every assignment, loaded once per reply: shown to the model and checked by the tools.
    topics: list[dict[str, Any]] = field(default_factory=list)
    # Names of the course folders (Notes page).
    folders: list[str] = field(default_factory=list)
    # The study plan from the DSA engine (smart_schedule), or None when it could not be built.
    plan: dict[str, Any] | None = None
    plan_problem: str = ""
    # Filled in by the tools, so the API can tell the website what happened in this reply.
    actions: list[str] = field(default_factory=list)
