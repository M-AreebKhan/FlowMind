import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from threading import Lock
from typing import Literal

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, Column, Integer, String, DateTime, select, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session

from algorithms import (
    smart_schedule,
    ActivityLinkedList,
    TaskBST,
)

logger = logging.getLogger("flowmind")

# =========================================
# DATABASE: SQLite locally, Neon on Vercel
# =========================================

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

# Keep local development easy, but do not use temporary SQLite on Vercel.
if not DATABASE_URL and not os.getenv("VERCEL"):
    DATABASE_URL = "sqlite:///./flowmind.db"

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
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    department = Column(String(100), nullable=False)
    assignee = Column(String(100), default="Unassigned")
    priority = Column(String(20), default="Medium")
    status = Column(String(20), default="Pending")
    due = Column(String(100), default="Not set")
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
    )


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
# SCHEMAS
# =========================================

class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    department: str = "Sales"
    assignee: str = "Unassigned"
    priority: Literal["High", "Medium", "Low"] = "Medium"
    due: str = "Not set"


class TaskResponse(TaskCreate):
    id: int
    status: Literal["Pending", "In Progress", "Completed"]

    model_config = {"from_attributes": True}


class TaskStatusUpdate(BaseModel):
    status: Literal["Pending", "In Progress", "Completed"]


class DependencyInput(BaseModel):
    before: int
    after: int


class ScheduleRequest(BaseModel):
    dependencies: list[DependencyInput] = Field(default_factory=list)


# =========================================
# DSA DATA STRUCTURES
# =========================================

activity_history = ActivityLinkedList()


def record_activity(action: str, task_id: int, title: str):
    activity_history.append({
        "action": action,
        "task_id": task_id,
        "title": title,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


def task_to_dict(task: Task) -> dict:
    return {
        "id": task.id,
        "title": task.title,
        "department": task.department,
        "assignee": task.assignee,
        "priority": task.priority,
        "status": task.status,
        "due": task.due,
    }


def build_task_bst(db: Session) -> TaskBST:
    tree = TaskBST()
    tasks = db.execute(select(Task)).scalars().all()
    for task in tasks:
        tree.insert(task_to_dict(task))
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
    version="1.1.0",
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
# TASK ROUTES
# =========================================

@app.get("/tasks", response_model=list[TaskResponse])
def get_tasks(db: Session = Depends(get_db)):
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
    db.refresh(task)
    record_activity("Created", task.id, task.title)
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
    record_activity(f"Status changed to {data.status}", task.id, task.title)
    return task


@app.delete("/tasks/{task_id}")
def delete_task(task_id: int, db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")

    title = task.title
    db.delete(task)
    db.commit()
    record_activity("Deleted", task_id, title)
    return {"message": "Task deleted successfully"}


# =========================================
# SMART SCHEDULING
# =========================================

@app.post("/smart-schedule")
def generate_smart_schedule(
    request: ScheduleRequest,
    db: Session = Depends(get_db),
):
    database_tasks = db.execute(
        select(Task).where(Task.status != "Completed")
    ).scalars().all()

    tasks = [
        {
            "id": task.id,
            "title": task.title,
            "priority": task.priority,
            "department": task.department,
        }
        for task in database_tasks
    ]
    dependencies = [
        dependency.model_dump()
        for dependency in request.dependencies
    ]

    try:
        return smart_schedule(tasks, dependencies)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


# =========================================
# LINKED LIST API
# =========================================

@app.get("/activity-history")
def get_activity_history():
    return {
        "data_structure": "Custom Singly Linked List",
        "total_activities": len(activity_history),
        "activities": activity_history.to_list(),
    }


# =========================================
# BINARY SEARCH TREE API
# =========================================

@app.get("/bst/search/{task_id}")
def search_task_with_bst(task_id: int, db: Session = Depends(get_db)):
    tree = build_task_bst(db)
    result = tree.search(task_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Task not found in BST")

    return {
        "data_structure": "Binary Search Tree",
        "search_key": task_id,
        "found": True,
        "task": result,
    }


@app.get("/bst/inorder")
def get_bst_inorder(db: Session = Depends(get_db)):
    tree = build_task_bst(db)
    tasks = tree.inorder()
    return {
        "data_structure": "Binary Search Tree",
        "traversal": "Inorder",
        "total_tasks": len(tasks),
        "tasks": tasks,
    }
