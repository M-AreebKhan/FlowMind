"""Course folders and notes.

    GET    /folders                      all folders, with note and assignment counts
    POST   /folders                      new folder {"name": "OOP"}
    DELETE /folders/{id}                 delete a folder and its notes (assignments stay)

    GET    /folders/{id}/notes           the notes in a folder (newest first)
    POST   /folders/{id}/notes           new typed note {"title", "content"}
    POST   /folders/{id}/upload          upload a PDF (multipart form, field "file")
    POST   /folders/{id}/summaries       AI study notes from some notes -> a new PDF note

    GET    /notes/search?q=...           search all notes (DSA: inverted index)
    GET    /notes/{id}                   one note with its text
    GET    /notes/{id}/pdf               the note as a PDF (view or download)
    DELETE /notes/{id}                   delete a note
"""

import logging
import re
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from algorithms import InvertedIndex
from chat.config import get_settings
from database import Folder, Note, Task, get_db
from notes.pdf_tools import extract_text, note_pdf, study_notes_pdf, study_notes_text
from notes.summarize import make_study_notes

log = logging.getLogger("flowmind.notes")
router = APIRouter(tags=["notes"])

# Vercel accepts request bodies up to about 4.5 MB, so uploads stay below that.
MAX_UPLOAD_BYTES = 4 * 1024 * 1024
MAX_NOTES_PER_SUMMARY = 10


# ---------------------------------------------------------------------
# Shapes of the JSON going in and out
# ---------------------------------------------------------------------

class FolderIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class FolderOut(BaseModel):
    id: int
    name: str
    note_count: int
    open_assignments: int  # assignments of this course that are not done yet


class NoteOut(BaseModel):
    id: int
    folder_id: int
    title: str
    kind: str  # "pdf" | "text" | "summary"
    file_name: str | None
    size_bytes: int
    word_count: int
    has_text: bool  # False for a scanned PDF without a text layer (can't be summarised)
    source_ids: list[int]
    created_at: datetime


class NoteDetail(NoteOut):
    content: str


class TextNoteIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=200_000)


class SummaryIn(BaseModel):
    note_ids: list[int] = Field(min_length=1, max_length=MAX_NOTES_PER_SUMMARY)
    title: str = Field(default="", max_length=200)


class SearchHit(BaseModel):
    note: NoteOut
    folder_name: str
    score: int  # how often the search words appear
    snippet: str


# ---------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------

def note_out(note: Note) -> NoteOut:
    return NoteOut(
        id=note.id,
        folder_id=note.folder_id,
        title=note.title,
        kind=note.kind,
        file_name=note.file_name,
        size_bytes=note.size_bytes or 0,
        word_count=len(note.content.split()) if note.content else 0,
        has_text=bool(note.content and note.content.strip()),
        source_ids=[int(i) for i in (note.source_ids or "").split(",") if i.isdigit()],
        created_at=note.created_at,
    )


def get_folder(db: Session, folder_id: int) -> Folder:
    folder = db.get(Folder, folder_id)
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")
    return folder


def get_note(db: Session, note_id: int) -> Note:
    note = db.get(Note, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


def safe_file_name(title: str) -> str:
    """A file name that works in every browser and operating system."""
    name = re.sub(r"[^A-Za-z0-9._ -]+", "", title).strip().replace(" ", "_")[:80]
    return (name or "note") + ".pdf"


def snippet(content: str, query_words: list[str], width: int = 160) -> str:
    """A short piece of the note around the first search word."""
    lower = content.lower()
    positions = [lower.find(word) for word in query_words if lower.find(word) != -1]
    start = max(0, min(positions) - width // 3) if positions else 0
    piece = " ".join(content[start:start + width].split())
    return ("…" if start > 0 else "") + piece + ("…" if start + width < len(content) else "")


# ---------------------------------------------------------------------
# Folders
# ---------------------------------------------------------------------

@router.get("/folders", response_model=list[FolderOut])
def list_folders(db: Session = Depends(get_db)):
    folders = db.execute(select(Folder).order_by(Folder.name)).scalars().all()
    note_counts = dict(db.execute(select(Note.folder_id, func.count()).group_by(Note.folder_id)).all())
    open_counts = dict(
        db.execute(
            select(func.lower(Task.course), func.count()).where(Task.status != "Completed").group_by(func.lower(Task.course))
        ).all()
    )
    return [
        FolderOut(
            id=f.id,
            name=f.name,
            note_count=note_counts.get(f.id, 0),
            open_assignments=open_counts.get(f.name.lower(), 0),
        )
        for f in folders
    ]


@router.post("/folders", response_model=FolderOut, status_code=201)
def create_folder(data: FolderIn, db: Session = Depends(get_db)):
    name = " ".join(data.name.split())
    if not name:
        raise HTTPException(status_code=422, detail="Folder name cannot be empty")
    exists = db.execute(select(Folder).where(func.lower(Folder.name) == name.lower())).scalar_one_or_none()
    if exists is not None:
        raise HTTPException(status_code=409, detail=f"A folder called \"{exists.name}\" already exists")
    folder = Folder(name=name)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return FolderOut(id=folder.id, name=folder.name, note_count=0, open_assignments=0)


@router.delete("/folders/{folder_id}")
def delete_folder(folder_id: int, db: Session = Depends(get_db)):
    folder = get_folder(db, folder_id)
    db.query(Note).filter(Note.folder_id == folder_id).delete()
    db.delete(folder)
    db.commit()
    return {"message": f"Folder \"{folder.name}\" deleted"}


# ---------------------------------------------------------------------
# Notes in a folder
# ---------------------------------------------------------------------

@router.get("/folders/{folder_id}/notes", response_model=list[NoteOut])
def list_notes(folder_id: int, db: Session = Depends(get_db)):
    get_folder(db, folder_id)
    notes = db.execute(select(Note).where(Note.folder_id == folder_id).order_by(Note.id.desc())).scalars().all()
    return [note_out(n) for n in notes]


@router.post("/folders/{folder_id}/notes", response_model=NoteOut, status_code=201)
def create_text_note(folder_id: int, data: TextNoteIn, db: Session = Depends(get_db)):
    get_folder(db, folder_id)
    note = Note(
        folder_id=folder_id,
        title=data.title.strip(),
        kind="text",
        content=data.content.strip(),
        size_bytes=len(data.content.encode("utf-8")),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_out(note)


@router.post("/folders/{folder_id}/upload", response_model=NoteOut, status_code=201)
async def upload_pdf(folder_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Save an uploaded PDF and the text inside it (for search and AI summaries)."""
    get_folder(db, folder_id)
    name = file.filename or "notes.pdf"
    if not name.lower().endswith(".pdf"):
        raise HTTPException(status_code=422, detail="Please upload a PDF file (.pdf).")

    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="That PDF is larger than 4 MB. Please upload a smaller file.")
    try:
        content = extract_text(data)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    note = Note(
        folder_id=folder_id,
        title=name.rsplit(".", 1)[0][:200] or "Uploaded notes",
        kind="pdf",
        content=content,
        file_name=name[:255],
        file_data=data,
        size_bytes=len(data),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_out(note)


# ---------------------------------------------------------------------
# AI study notes
# ---------------------------------------------------------------------

@router.post("/folders/{folder_id}/summaries", response_model=NoteOut, status_code=201)
async def summarize_notes(folder_id: int, data: SummaryIn, db: Session = Depends(get_db)):
    """
    Make AI study notes from some notes in this folder, save them as a new PDF note.

    1. Load the chosen notes (they must be in this folder and contain text).
    2. The AI agent returns structured study notes (notes/summarize.py).
    3. They are laid out as a PDF (notes/pdf_tools.py) and saved in the folder.
    """
    if not get_settings().chat_enabled:
        raise HTTPException(
            status_code=503,
            detail="AI summaries aren't set up yet. Add OPENAI_API_KEY to backend/.env and restart the backend.",
        )
    folder = get_folder(db, folder_id)
    wanted = list(dict.fromkeys(data.note_ids))
    notes = db.execute(select(Note).where(Note.id.in_(wanted), Note.folder_id == folder_id)).scalars().all()
    by_id = {n.id: n for n in notes}
    missing = [i for i in wanted if i not in by_id]
    if missing:
        raise HTTPException(status_code=404, detail=f"These notes aren't in the {folder.name} folder: {missing}")
    sources = [by_id[i] for i in wanted]
    empty = [n.title for n in sources if not (n.content or "").strip()]
    if empty:
        raise HTTPException(
            status_code=422,
            detail="These notes have no readable text (a scanned PDF?): " + ", ".join(empty),
        )

    try:
        study = await make_study_notes(folder.name, [(n.title, n.content) for n in sources], data.title.strip())
    except Exception as error:
        log.exception("AI summary failed (folder %s)", folder_id)
        raise HTTPException(status_code=502, detail="The AI couldn't make the study notes right now. Please try again.") from error

    notes_dict = study.model_dump()
    title = data.title.strip() or study.title
    notes_dict["title"] = title
    pdf_bytes = study_notes_pdf(notes_dict, folder.name, [n.title for n in sources])

    summary = Note(
        folder_id=folder_id,
        title=title[:200],
        kind="summary",
        content=study_notes_text(notes_dict),
        file_name=safe_file_name(title),
        file_data=pdf_bytes,
        size_bytes=len(pdf_bytes),
        source_ids=",".join(str(n.id) for n in sources),
    )
    db.add(summary)
    db.commit()
    db.refresh(summary)
    return note_out(summary)


# ---------------------------------------------------------------------
# Search (DSA 8: inverted index) - defined before /notes/{note_id}
# ---------------------------------------------------------------------

@router.get("/notes/search", response_model=list[SearchHit])
def search_notes(q: str, db: Session = Depends(get_db)):
    """
    Search every note's title and text.

    1. Build an inverted index (word -> notes) from all notes. O(total words)
    2. Look up the query words and keep notes that contain all of them.
    """
    notes = db.execute(select(Note)).scalars().all()
    index = InvertedIndex()
    for note in notes:
        index.add(note.id, f"{note.title} {note.content}")

    by_id = {n.id: n for n in notes}
    folders = {f.id: f.name for f in db.execute(select(Folder)).scalars().all()}
    words = InvertedIndex.words(q)
    return [
        SearchHit(
            note=note_out(by_id[note_id]),
            folder_name=folders.get(by_id[note_id].folder_id, "?"),
            score=score,
            snippet=snippet(by_id[note_id].content or by_id[note_id].title, words),
        )
        for note_id, score in index.search(q)[:20]
    ]


# ---------------------------------------------------------------------
# One note
# ---------------------------------------------------------------------

@router.get("/notes/{note_id}", response_model=NoteDetail)
def read_note(note_id: int, db: Session = Depends(get_db)):
    note = get_note(db, note_id)
    return NoteDetail(**note_out(note).model_dump(), content=note.content or "")


@router.get("/notes/{note_id}/pdf")
def note_as_pdf(note_id: int, download: bool = False, db: Session = Depends(get_db)):
    """The note as a PDF: the uploaded or generated file, or a typed note laid out as a PDF."""
    note = get_note(db, note_id)
    if note.file_data:
        data, file_name = note.file_data, note.file_name or safe_file_name(note.title)
    else:
        folder = db.get(Folder, note.folder_id)
        data = note_pdf(note.title, folder.name if folder else "Notes", note.content or "")
        file_name = safe_file_name(note.title)

    disposition = "attachment" if download else "inline"
    ascii_name = file_name.encode("ascii", "ignore").decode() or "note.pdf"
    return Response(
        content=bytes(data),
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{ascii_name}"'},
    )


@router.delete("/notes/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db)):
    note = get_note(db, note_id)
    db.delete(note)
    db.commit()
    return {"message": "Note deleted"}
