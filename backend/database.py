"""
FlowMind - database
===================

All tables live here (SQLite locally, Neon PostgreSQL when deployed on Vercel):

    tasks     one row = one assignment (title, course, priority, status, hours, deadline)
    folders   one row = one course folder (SE, ISL, DSA, ...)
    notes     one row = one note inside a folder:
                - "pdf"      a PDF the student uploaded (file kept + its text)
                - "text"     a note typed in the app
                - "summary"  study notes the AI made from other notes (PDF kept + its text)

Files are stored in the database itself (the `file_data` column), so they work the
same on a laptop and on Vercel, where the server has no permanent disk.
"""

import logging
import os
from datetime import datetime, timezone
from threading import Lock

from fastapi import HTTPException
from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import DeclarativeBase, sessionmaker

logger = logging.getLogger("flowmind")

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

# Keep local development easy, but do not use temporary SQLite on Vercel.
if not DATABASE_URL and not os.getenv("VERCEL"):
    DATABASE_URL = "sqlite:///./flowmind.db"

# SQLAlchemy needs the "postgresql+psycopg://" prefix to use the psycopg driver.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

# Course folders created the first time the app starts.
DEFAULT_FOLDERS = ["SE", "ISL", "DSA"]


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Task(Base):
    """
    The `tasks` table. One row = one assignment.

    FlowMind started as a task manager, so the table keeps its old name. The
    course is stored in the old "department" column, so databases created
    earlier keep working.
    """

    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)                     # e.g. "Lab report 2"
    course = Column("department", String(100), nullable=False)      # e.g. "SE"
    priority = Column(String(20), default="Medium")
    status = Column(String(20), default="Pending")
    hours = Column(Float, default=1, nullable=False, server_default="1")  # work time needed
    due = Column(String(100), default="Not set")                    # deadline "YYYY-MM-DD"
    created_at = Column(DateTime, default=utc_now)


class Folder(Base):
    """One course folder, e.g. "SE". Notes live inside folders."""

    __tablename__ = "folders"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(60), nullable=False, unique=True)
    created_at = Column(DateTime, default=utc_now)


class Note(Base):
    """One note inside a folder: an uploaded PDF, a typed note, or an AI summary."""

    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    folder_id = Column(Integer, ForeignKey("folders.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    kind = Column(String(20), nullable=False)             # "pdf" | "text" | "summary"
    content = Column(Text, nullable=False, default="")    # the text: typed, extracted from the PDF, or the summary
    file_name = Column(String(255), nullable=True)        # original file name (uploads) or generated name
    file_data = Column(LargeBinary, nullable=True)        # the PDF itself (uploads and summaries)
    size_bytes = Column(Integer, nullable=False, default=0)
    source_ids = Column(String(500), nullable=True)       # summaries: ids of the notes they were made from, "3,5"
    created_at = Column(DateTime, default=utc_now)


def add_missing_columns(db_engine):
    """
    Databases created before the planner update have no `hours` column.
    create_all() never changes an existing table, so add it here.
    Existing rows get 1 hour.
    """
    columns = {column["name"] for column in inspect(db_engine).get_columns("tasks")}
    if "hours" not in columns:
        with db_engine.begin() as connection:
            connection.execute(text("ALTER TABLE tasks ADD COLUMN hours FLOAT DEFAULT 1 NOT NULL"))
        logger.info("Added the missing 'hours' column to the tasks table")


def create_default_folders(session_factory):
    """The first time the app runs (no folders yet), create SE, ISL and DSA."""
    with session_factory() as session:
        if session.query(Folder).count() == 0:
            session.add_all(Folder(name=name) for name in DEFAULT_FOLDERS)
            session.commit()


engine = None
SessionLocal = None
db_error = None
_db_lock = Lock()


def initialize_database() -> bool:
    """Initialize once per running instance; report errors without crashing imports."""
    global engine, SessionLocal, db_error

    if SessionLocal is not None:
        return True

    with _db_lock:
        if SessionLocal is not None:
            return True

        if not DATABASE_URL:
            db_error = "DATABASE_URL is missing"
            logger.error("DATABASE_URL has not been set for the backend")
            return False

        new_engine = None
        try:
            connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
            new_engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
            Base.metadata.create_all(bind=new_engine)
            add_missing_columns(new_engine)
            factory = sessionmaker(bind=new_engine)
            create_default_folders(factory)
            engine = new_engine
            SessionLocal = factory
            db_error = None
            return True
        except Exception as error:
            db_error = type(error).__name__
            logger.exception("FlowMind database initialization failed")
            if new_engine is not None:
                new_engine.dispose()
            return False


def get_db():
    """Give each request its own database session and always close it afterwards."""
    if not initialize_database():
        raise HTTPException(status_code=503, detail="Database unavailable. Check backend runtime logs.")

    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
