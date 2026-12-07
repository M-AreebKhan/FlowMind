"""
FlowMind - FastAPI backend (smart study planner)
================================================

A "task" in this API is one study topic: a title, a course, a priority,
the hours it needs and a deadline. Prerequisites between topics
("study Recursion before Trees") are the edges of a graph.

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
from threading import Lock
from typing import Literal

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, inspect, Column, Float, Integer, String, DateTime, select, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session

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

logger = logging.getLogger("flowmind")

# Connect to OpenAI once at start-up (does nothing in mock mode, i.e. without an API key).
configure_openai()

# =========================================
# DATABASE: SQLite locally, Neon on Vercel
# =========================================

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

# Keep local development easy, but do not use temporary SQLite on Vercel.
if not DATABASE_URL and not os.getenv("VERCEL"):
    DATABASE_URL = "sqlite:///./flowmind.db"

# SQLAlchemy needs the "postgresql+psycopg://" prefix to use the psycopg driver.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://", "postgresql+psycopg://", 1
    )
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://", "postgresql+psycopg://", 1
    )


class Base(DeclarativeBase):
    pass


class Task(Base):
    """
    The `tasks` table. One row = one study topic.

    FlowMind started as a task manager and is now a study planner, so the
    table keeps its old name. The topic's course is stored in the old
    "department" column, so databases created earlier keep working.
    """

    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)                     # topic, e.g. "Recursion"
    course = Column("department", String(100), nullable=False)      # e.g. "DSA"
    priority = Column(String(20), default="Medium")
    status = Column(String(20), default="Pending")
    hours = Column(Float, default=1, nullable=False, server_default="1")  # study time needed
    due = Column(String(100), default="Not set")                    # deadline "YYYY-MM-DD"
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
    )


def add_missing_columns(db_engine):
    """
    Databases created before the study-planner update have no `hours`
    column. create_all() never changes an existing table, so add it here.
    Existing rows get 1 hour.
    """
    columns = {column["name"] for column in inspect(db_engine).get_columns("tasks")}
    if "hours" not in columns:
        with db_engine.begin() as connection:
            connection.execute(text("ALTER TABLE tasks ADD COLUMN hours FLOAT DEFAULT 1 NOT NULL"))
        logger.info("Added the missing 'hours' column to the tasks table")


engine = None
SessionLocal = None
_db_error = None
_db_lock = Lock()


def initialize_database() -> bool:
    """Initialize once per running instance; report errors without crashing imports."""
    global engine, SessionLocal, _db_error

    if SessionLocal is not None:
        return True

    with _db_lock:
        if SessionLocal is not None:
            return True

        if not DATABASE_URL:
            _db_error = "DATABASE_URL is missing"
            logger.error("DATABASE_URL has not been set for the backend")
            return False

        new_engine = None
        try:
            connect_args = (
                {"check_same_thread": False}
                if DATABASE_URL.startswith("sqlite")
                else {}
            )
            new_engine = create_engine(
                DATABASE_URL,
                connect_args=connect_args,
                pool_pre_ping=True,
            )
            Base.metadata.create_all(bind=new_engine)
            add_missing_columns(new_engine)
            engine = new_engine
            SessionLocal = sessionmaker(bind=engine)
            _db_error = None
            return True
        except Exception as error:
            _db_error = type(error).__name__
            logger.exception("FlowMind database initialization failed")
            if new_engine is not None:
                new_engine.dispose()
            return False


# =========================================
# SCHEMAS (shape of the JSON going in and out)
# =========================================

class TaskCreate(BaseModel):
    """A new study topic."""

    title: str = Field(min_length=1, max_length=200)
    course: str = Field(default="General", min_length=1, max_length=100)
    priority: Literal["High", "Medium", "Low"] = "Medium"
    hours: float = Field(default=1, gt=0, le=200)   # study hours needed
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
    description="Smart Workflow & Task Optimization System",
    version="1.2.0",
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


def get_db():
    """Give each request its own database session and always close it afterwards."""
    if not initialize_database():
        raise HTTPException(
            status_code=503,
            detail="Database unavailable. Check backend runtime logs.",
        )

    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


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
                "error_type": _db_error,
            },
        )

    try:
        with engine.connect() as connection:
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
    Build the study plan for every topic that is not Completed yet.

    Request body: {"dependencies": [{"before": 1, "after": 2}, ...]}
    (the Study Path page stores these prerequisites in the browser and sends them here)

    Flow:
      1. Load the open topics (graph vertices) from the database.
      2. Read the prerequisites (graph edges) from the request body.
      3. smart_schedule() builds the graph, runs Kahn's algorithm with a
         min-heap (earliest deadline first, then priority), detects cycles
         and finds the critical path (longest prerequisite chain).
    """
    # 1. Vertices: topics that still need to be studied.
    database_tasks = db.execute(
        select(Task).where(Task.status != "Completed")
    ).scalars().all()

    tasks = [task_to_dict(task) for task in database_tasks]

    # 2. Edges: the prerequisite arrows drawn on the Study Path page.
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

    # The coach sees every topic (and, through the DSA engine, the study plan).
    topics = [task_to_dict(task) for task in db.execute(select(Task).order_by(Task.id)).scalars().all()]

    events = run_turn(
        coach(),
        [message.model_dump() for message in data.messages],
        topics=topics,
        dependencies=[dependency.model_dump() for dependency in data.dependencies],
        open_session=lambda: SessionLocal(),
        record_activity=record_activity,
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
