"""
FlowMind - FastAPI backend (student workspace)
==============================================

A "task" in this API is one assignment: a title, a course, a priority,
the hours of work it needs and a deadline. Prerequisites between
assignments ("finish the design doc before the final report") are the
edges of a graph. Course folders and notes live in notes/ (see below).

How one request travels through the backend:

    Browser (Next.js frontend)
        |   HTTP request, e.g.  POST /smart-schedule
        v
    main.py (this file)
        1. FastAPI checks the JSON body against a Pydantic schema
           (TaskCreate, TaskStatusUpdate, ScheduleRequest, ...).
        2. get_db() opens a database session
           (SQLite locally, Neon PostgreSQL when deployed on Vercel).
        3. The route reads / writes tasks with SQLAlchemy.
        4. DSA work is handed to algorithms.py:
              create / status change / delete  ->  ActivityLinkedList.append()
              GET  /activity-history           ->  ActivityLinkedList.to_list()
              GET  /bst/search/{task_id}       ->  TaskBST.search_with_path()
              GET  /bst/inorder                ->  TaskBST.inorder()
              POST /smart-schedule             ->  smart_schedule()
                                                   (graph + Kahn's algorithm + min-heap
                                                    + critical path)
        AI study coach (chat/ folder, OpenAI Agents SDK):
              POST /chat                       ->  chat.service.run_turn() (streamed reply)
        Course folders + notes (notes/ folder):
              /folders, /notes, upload a PDF, AI summary -> study-notes PDF,
              GET /notes/search                ->  InvertedIndex (hash map search)
        5. The result goes back to the browser as JSON.

Run locally:   uvicorn main:app --reload
API docs:      http://127.0.0.1:8000/docs
"""

import json
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from functools import lru_cache
from typing import Literal

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

# Tables and the database connection live in database.py.
import database
from database import Folder, Task, get_db, initialize_database

# The DSA engine. Everything algorithm-related lives in algorithms.py.
from algorithms import (
    smart_schedule,
    ActivityLinkedList,
    CircularDependencyError,
    TaskBST,
)

# The AI study coach (OpenAI Agents SDK). Everything chat-related lives in the chat/ folder.
from chat.coach import build_coach
from chat.config import get_settings as get_chat_settings
from chat.service import Event, run_turn
from chat.setup import configure_openai

# Course folders and notes (upload, AI summary to PDF, search).
from notes.routes import router as notes_router

logger = logging.getLogger("flowmind")

# Connect to OpenAI once at start-up (does nothing in mock mode, i.e. without an API key).
configure_openai()

# =========================================
# SCHEMAS (shape of the JSON going in and out)
# =========================================

class TaskCreate(BaseModel):
    """A new assignment."""

    title: str = Field(min_length=1, max_length=200)
    course: str = Field(default="General", min_length=1, max_length=100)
    priority: Literal["High", "Medium", "Low"] = "Medium"
    hours: float = Field(default=1, gt=0, le=200)   # hours of work needed
    due: str = "Not set"                            # deadline "YYYY-MM-DD"


class TaskResponse(TaskCreate):
    id: int
    status: Literal["Pending", "In Progress", "Completed"]

    model_config = {"from_attributes": True}


class TaskStatusUpdate(BaseModel):
    status: Literal["Pending", "In Progress", "Completed"]


class DependencyInput(BaseModel):
    """One graph edge: task `before` must be finished before task `after`."""

    before: int
    after: int


class ScheduleRequest(BaseModel):
    dependencies: list[DependencyInput] = Field(default_factory=list)


# =========================================
# DSA DATA STRUCTURES
# =========================================

# DSA 1 - Singly Linked List.
# One shared list for the whole backend. It lives in memory, so it is empty
# again after a restart (on Vercel that can happen at any time).
activity_history = ActivityLinkedList()


def record_activity(action: str, task_id: int, title: str):
    """Append one activity to the linked list. O(1) thanks to the tail pointer."""
    activity_history.append({
        "action": action,
        "task_id": task_id,
        "title": title,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


def task_to_dict(task: Task) -> dict:
    """Convert a database row into a plain dict that the DSA code can use."""
    return {
        "id": task.id,
        "title": task.title,
        "course": task.course,
        "priority": task.priority,
        "status": task.status,
        "hours": task.hours,
        "due": task.due,
    }


def build_task_bst(db: Session) -> TaskBST:
    """
    DSA 2 - Binary Search Tree.

    1. Load every task sorted by ID (the database does the sorting).
    2. Build a BALANCED BST from that sorted list (middle task = root).
       Inserting sorted IDs one by one would create a long chain instead of
       a tree; see the BST notes in algorithms.py.
    """
    tasks = db.execute(select(Task).order_by(Task.id)).scalars().all()
    tree = TaskBST()
    tree.build_balanced([task_to_dict(task) for task in tasks])
    return tree


# =========================================
# APP SETUP
# =========================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="FlowMind API",
    description="Student workspace: assignments, smart planning, course notes and an AI study coach",
    version="2.0.0",
    lifespan=lifespan,
)

# Allow the permanent production site and this project's Vercel preview URLs.
# Keep unrelated domains blocked; do not use allow_origins=["*"].
allowed_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://flow-mind-xi.vercel.app",
]

frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
if frontend_url and frontend_url not in allowed_origins:
    allowed_origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https://flow-mind-[a-z0-9]+-m-areebkhan\.vercel\.app$",
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(notes_router)


# =========================================
# BASIC ROUTES
# =========================================

@app.get("/")
def home():
    return {
        "message": "FlowMind Backend is Running!",
        "status": "success",
    }


@app.get("/health")
def health():
    if not initialize_database():
        return JSONResponse(
            status_code=503,
            content={
                "status": "degraded",
                "database": "unavailable",
                "error_type": database.db_error,
            },
        )

    try:
        with database.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception as error:
        logger.exception("FlowMind database health check failed")
        return JSONResponse(
            status_code=503,
            content={
                "status": "degraded",
                "database": "unavailable",
                "error_type": type(error).__name__,
            },
        )


# =========================================
# TASK ROUTES (create, read, update status, delete)
# Every change is also recorded in the activity linked list.
# =========================================

@app.get("/tasks", response_model=list[TaskResponse])
def get_tasks(db: Session = Depends(get_db)):
    # Newest tasks first.
    return db.query(Task).order_by(Task.id.desc()).all()


@app.post("/tasks", response_model=TaskResponse, status_code=201)
def create_task(data: TaskCreate, db: Session = Depends(get_db)):
    if not data.title.strip():
        raise HTTPException(status_code=422, detail="Task title cannot be empty")

    values = data.model_dump()
    values["title"] = data.title.strip()
    task = Task(**values)

    db.add(task)
    db.commit()
    db.refresh(task)                                    # loads the new ID from the database
    record_activity("Created", task.id, task.title)     # DSA 1: linked list append
    return task


@app.patch("/tasks/{task_id}/status", response_model=TaskResponse)
def update_task_status(
    task_id: int,
    data: TaskStatusUpdate,
    db: Session = Depends(get_db),
):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")

    task.status = data.status
    db.commit()
    db.refresh(task)
    record_activity(f"Status changed to {data.status}", task.id, task.title)   # DSA 1
    return task


@app.delete("/tasks/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")

    title = task.title
    db.delete(task)
    db.commit()
    record_activity("Deleted", task_id, title)          # DSA 1
    return {"message": "Task deleted successfully"}


# =========================================
# SMART SCHEDULING (DSA 4 + 5 + 6)
# =========================================

@app.post("/smart-schedule")
def generate_smart_schedule(
    request: ScheduleRequest,
    db: Session = Depends(get_db),
):
    """
    Build the plan for every assignment that is not Completed yet.

    Request body: {"dependencies": [{"before": 1, "after": 2}, ...]}
    (the Plan page stores these prerequisites in the browser and sends them here)

    Flow:
      1. Load the open assignments (graph vertices) from the database.
      2. Read the prerequisites (graph edges) from the request body.
      3. smart_schedule() builds the graph, runs Kahn's algorithm with a
         min-heap (earliest deadline first, then priority), detects cycles
         and finds the critical path (longest prerequisite chain).
    """
    # 1. Vertices: assignments that still need to be done.
    database_tasks = db.execute(
        select(Task).where(Task.status != "Completed")
    ).scalars().all()

    tasks = [task_to_dict(task) for task in database_tasks]

    # 2. Edges: the prerequisite arrows drawn on the Plan page.
    dependencies = [
        dependency.model_dump()
        for dependency in request.dependencies
    ]

    # 3. Run the DSA engine.
    try:
        return smart_schedule(tasks, dependencies)
    except CircularDependencyError as error:
        # A loop such as A -> B -> A: tell the frontend which tasks are stuck
        # so it can highlight them on the graph.
        raise HTTPException(
            status_code=400,
            detail={
                "message": str(error),
                "blocked_task_ids": error.blocked_task_ids,
            },
        ) from error
    except ValueError as error:
        # Other invalid input, e.g. a dependency pointing to a missing task.
        raise HTTPException(status_code=400, detail=str(error)) from error


# =========================================
# AI STUDY COACH (OpenAI)
# =========================================

class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatIn(BaseModel):
    """The conversation so far (oldest first, ending with the student's new message) + the prerequisites."""

    messages: list[ChatMessageIn] = Field(min_length=1, max_length=60)
    dependencies: list[DependencyInput] = Field(default_factory=list)


@lru_cache
def coach():
    return build_coach()


def _sse(events: AsyncIterator[Event]) -> AsyncIterator[str]:
    """Each event becomes one Server-Sent Event, for example:  event: delta / data: {"text": "Hi"} / blank line."""

    async def stream() -> AsyncIterator[str]:
        async for name, data in events:
            yield f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    return stream()


@app.post(
    "/chat",
    responses={
        200: {"content": {"text/event-stream": {}}, "description": "The reply, streamed"},
        422: {"description": "Empty or too-long message"},
        503: {"description": "The assistant is in mock mode (OPENAI_MOCK_MODE, or no real OpenAI key)"},
    },
)
async def chat(data: ChatIn, db: Session = Depends(get_db)) -> StreamingResponse:
    """
    One message to the study coach; the reply is streamed back as Server-Sent Events
    (see chat/service.py for the events). Errors before streaming starts are normal JSON.
    """
    settings = get_chat_settings()
    if not settings.chat_enabled:
        raise HTTPException(
            status_code=503,
            detail="The AI study coach isn't set up yet. Add OPENAI_API_KEY to backend/.env and restart the backend.",
        )
    latest = data.messages[-1]
    if latest.role != "user":
        raise HTTPException(status_code=422, detail="The last message must come from the student.")
    if len(latest.content) > settings.chat_max_message_chars:
        raise HTTPException(
            status_code=422,
            detail=f"Please keep messages under {settings.chat_max_message_chars} characters.",
        )

    # The coach sees every assignment (and, through the DSA engine, the plan).
    topics = [task_to_dict(task) for task in db.execute(select(Task).order_by(Task.id)).scalars().all()]

    events = run_turn(
        coach(),
        [message.model_dump() for message in data.messages],
        topics=topics,
        dependencies=[dependency.model_dump() for dependency in data.dependencies],
        open_session=lambda: database.SessionLocal(),
        record_activity=record_activity,
        folders=[folder.name for folder in db.execute(select(Folder).order_by(Folder.name)).scalars().all()],
    )
    return StreamingResponse(
        _sse(events),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# =========================================
# LINKED LIST API (DSA 1)
# =========================================

@app.get("/activity-history")
def get_activity_history():
    """Walk the linked list from head to tail (oldest activity first)."""
    return {
        "data_structure": "Custom Singly Linked List",
        "total_activities": len(activity_history),
        "activities": activity_history.to_list(),
    }


# =========================================
# BINARY SEARCH TREE API (DSA 2)
# =========================================

@app.get("/bst/search/{task_id}")
def search_task_with_bst(task_id: int, db: Session = Depends(get_db)):
    """
    Find one task by ID with the BST.

    Besides the task, the response includes the search `path` (the IDs the
    search compared with, from the root down), so the frontend can show
    how the BST search moved through the tree.
    """
    tree = build_task_bst(db)
    result, path = tree.search_with_path(task_id)

    if result is None:
        if not path:
            detail = "The tree is empty. Create a task first."
        else:
            visited = " -> ".join(f"#{key}" for key in path)
            detail = (
                f"Task #{task_id} not found. "
                f"The BST checked {len(path)} node(s): {visited}"
            )
        raise HTTPException(status_code=404, detail=detail)

    return {
        "data_structure": "Binary Search Tree",
        "search_key": task_id,
        "found": True,
        "task": result,
        "path": path,
        "comparisons": len(path),
        "tree_height": tree.height(),
    }


@app.get("/bst/inorder")
def get_bst_inorder(db: Session = Depends(get_db)):
    """In-order traversal of the BST = all tasks sorted by ID."""
    tree = build_task_bst(db)
    tasks = tree.inorder()
    return {
        "data_structure": "Binary Search Tree",
        "traversal": "Inorder",
        "total_tasks": len(tasks),
        "tasks": tasks,
    }
