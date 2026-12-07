"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  Loader2,
  NotebookPen,
  PenLine,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { useTasks } from "@/components/TasksProvider";
import { Alert, Card, CardHeader, CourseBadge, DsaTag, EmptyState, PageHeader, button, inputClass } from "@/components/ui";
import { ApiError, api, errorMessage, notePdfUrl } from "@/lib/api";
import type { Folder, Note, SearchHit } from "@/lib/types";

// =====================================================================
// NOTES: course folders (SE, ISL, DSA, ...). In each folder you can upload
// PDFs, type notes, and let the AI turn notes into a study-notes PDF.
// Search uses the backend's inverted index (DSA 8).
// =====================================================================

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // the backend accepts up to 4 MB

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso.endsWith("Z") ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function NotesPage() {
  const { notify } = useTasks();
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [foldersError, setFoldersError] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [notesVersion, setNotesVersion] = useState(0); // +1 = reload the notes and folder counts
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [uploading, setUploading] = useState(false);
  const [writing, setWriting] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Load the folders (again after every change, because the counts change).
  useEffect(() => {
    let cancelled = false;
    api
      .getFolders()
      .then((data) => {
        if (cancelled) return;
        setFolders(data);
        setFoldersError("");
        // Open the first folder the first time.
        setSelectedId((current) => (current !== null && data.some((f) => f.id === current) ? current : (data[0]?.id ?? null)));
      })
      .catch((error) => {
        if (!cancelled) setFoldersError(errorMessage(error, "Unable to load folders."));
      });
    return () => {
      cancelled = true;
    };
  }, [notesVersion]);

  // Load the notes of the open folder.
  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    api
      .getNotes(selectedId)
      .then((data) => {
        if (!cancelled) setNotes(data);
      })
      .catch((error) => {
        if (!cancelled) notify(errorMessage(error, "Unable to load notes."), "error");
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, notesVersion, notify]);

  const folder = folders?.find((f) => f.id === selectedId) ?? null;
  const visibleNotes = notes && notes.length > 0 && notes[0].folder_id !== selectedId ? null : notes;
  const selectedNotes = (visibleNotes ?? []).filter((n) => selected.has(n.id));

  function openFolder(id: number) {
    setSelectedId(id);
    setSelected(new Set());
    setNotes(null);
  }

  function reload() {
    setNotesVersion((value) => value + 1);
  }

  function toggle(note: Note) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(note.id)) next.delete(note.id);
      else next.add(note.id);
      return next;
    });
  }

  async function upload(file: File) {
    if (!folder) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      notify("Please choose a PDF file.", "error");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      notify("That PDF is larger than 4 MB. Please choose a smaller file.", "error");
      return;
    }
    setUploading(true);
    try {
      const note = await api.uploadPdf(folder.id, file);
      notify(
        note.has_text
          ? `"${note.title}" uploaded to ${folder.name}`
          : `"${note.title}" uploaded, but it has no readable text (a scanned PDF?), so it can't be summarized`,
        note.has_text ? "success" : "error"
      );
      reload();
    } catch (error) {
      notify(errorMessage(error, "Upload failed."), "error");
    } finally {
      setUploading(false);
    }
  }

  async function remove(note: Note) {
    if (!window.confirm(`Delete "${note.title}"? This can't be undone.`)) return;
    try {
      await api.deleteNote(note.id);
      setSelected((current) => {
        const next = new Set(current);
        next.delete(note.id);
        return next;
      });
      notify(`"${note.title}" deleted`);
      reload();
    } catch (error) {
      notify(errorMessage(error, "Unable to delete the note."), "error");
    }
  }

  async function removeFolder() {
    if (!folder) return;
    const count = folder.note_count;
    if (!window.confirm(`Delete the ${folder.name} folder and its ${count} note${count === 1 ? "" : "s"}? Assignments stay. This can't be undone.`)) return;
    try {
      await api.deleteFolder(folder.id);
      notify(`Folder ${folder.name} deleted`);
      setSelectedId(null);
      setSelected(new Set());
      reload();
    } catch (error) {
      notify(errorMessage(error, "Unable to delete the folder."), "error");
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Courses"
        title="Notes"
        description="A folder for every course. Upload PDFs or type notes, then let AI turn them into study-notes PDFs you can download."
      />

      {foldersError && (
        <Alert tone="error" title="The backend is not reachable" className="mb-6">
          {foldersError}
        </Alert>
      )}

      <SearchNotes
        onOpen={(hit) => {
          openFolder(hit.note.folder_id);
        }}
      />

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* ---------- Folders ---------- */}
        <FolderList
          folders={folders}
          selectedId={selectedId}
          onOpen={openFolder}
          onCreated={(created) => {
            notify(`Folder ${created.name} created`);
            openFolder(created.id);
            reload();
          }}
        />

        {/* ---------- Notes in the open folder ---------- */}
        <Card>
          {!folder ? (
            <EmptyState
              icon={FolderOpen}
              title={folders === null ? "Loading folders…" : "Pick or create a folder"}
              description="Every course gets its own folder, for example SE, ISL or DSA."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                  <CourseBadge course={folder.name} size={38} />
                  <div className="min-w-0">
                    <h2 className="wrap-anywhere text-lg font-semibold text-fg">{folder.name}</h2>
                    <p className="text-xs text-subtle">
                      {folder.note_count} note{folder.note_count === 1 ? "" : "s"} · {folder.open_assignments} open assignment
                      {folder.open_assignments === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = ""; // allow choosing the same file again
                      if (file) void upload(file);
                    }}
                  />
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className={`${button.secondary} h-9 px-3`}>
                    {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                    {uploading ? "Uploading…" : "Upload PDF"}
                  </button>
                  <button type="button" onClick={() => setWriting(true)} className={`${button.secondary} h-9 px-3`}>
                    <PenLine size={15} />
                    Write note
                  </button>
                  <button type="button" onClick={() => void removeFolder()} aria-label={`Delete the ${folder.name} folder`} title="Delete folder" className={button.iconDanger}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Selection bar: appears when notes are ticked */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-accent/[0.05] px-5 py-3">
                <p className="flex items-center gap-2 text-xs text-fg-soft">
                  <Sparkles size={14} className="shrink-0 text-accent-fg" />
                  {selectedNotes.length === 0
                    ? "Tick one or more notes, then make AI study notes from them."
                    : `${selectedNotes.length} note${selectedNotes.length === 1 ? "" : "s"} selected`}
                </p>
                <div className="flex items-center gap-2">
                  {selectedNotes.length > 0 && (
                    <button type="button" onClick={() => setSelected(new Set())} className={`${button.ghost} h-8 px-2.5`}>
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selectedNotes.length === 0}
                    onClick={() => setSummarizing(true)}
                    className={`${button.primary} h-9 px-3`}
                  >
                    <Sparkles size={15} />
                    Summarize with AI
                  </button>
                </div>
              </div>

              {visibleNotes === null ? (
                <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted">
                  <Loader2 size={17} className="animate-spin" />
                  Loading notes…
                </div>
              ) : visibleNotes.length === 0 ? (
                <EmptyState
                  icon={NotebookPen}
                  title={`No notes in ${folder.name} yet`}
                  description="Upload lecture PDFs or type your own notes. Then tick them and press Summarize with AI."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <button type="button" onClick={() => fileInput.current?.click()} className={button.primary}>
                        <Upload size={16} />
                        Upload PDF
                      </button>
                      <button type="button" onClick={() => setWriting(true)} className={button.secondary}>
                        <PenLine size={16} />
                        Write note
                      </button>
                    </div>
                  }
                />
              ) : (
                <ul className="divide-y divide-line">
                  {visibleNotes.map((note) => (
                    <NoteRow
                      key={note.id}
                      note={note}
                      checked={selected.has(note.id)}
                      onToggle={() => toggle(note)}
                      onDelete={() => void remove(note)}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>
      </div>

      {writing && folder && (
        <WriteNoteDialog
          folder={folder}
          onClose={() => setWriting(false)}
          onSaved={(note) => {
            setWriting(false);
            notify(`"${note.title}" saved in ${folder.name}`);
            reload();
          }}
        />
      )}

      {summarizing && folder && (
        <SummarizeDialog
          folder={folder}
          notes={selectedNotes}
          onClose={() => setSummarizing(false)}
          onDone={(summary) => {
            setSummarizing(false);
            setSelected(new Set());
            notify(`Study notes "${summary.title}" saved in ${folder.name}`);
            reload();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// Folder list + "New folder"
// ---------------------------------------------------------------------

function FolderList({
  folders,
  selectedId,
  onOpen,
  onCreated,
}: {
  folders: Folder[] | null;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onCreated: (folder: Folder) => void;
}) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      const folder = await api.createFolder(name.trim());
      setName("");
      onCreated(folder);
    } catch (err) {
      setError(errorMessage(err, "Unable to create the folder."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader icon={FolderOpen} title="Course folders" description="One folder per course." />
      <ul className="space-y-1 p-2">
        {folders === null ? (
          <li className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
            <Loader2 size={15} className="animate-spin" />
            Loading…
          </li>
        ) : (
          folders.map((folder) => {
            const active = folder.id === selectedId;
            return (
              <li key={folder.id}>
                <button
                  type="button"
                  onClick={() => onOpen(folder.id)}
                  aria-current={active ? "true" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active ? "bg-accent/12 text-fg ring-1 ring-accent/30" : "text-fg-soft hover:bg-fg/[0.04]"
                  }`}
                >
                  <CourseBadge course={folder.name} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium" title={folder.name}>
                      {folder.name}
                    </span>
                    <span className="block truncate text-[11px] text-subtle">
                      {folder.note_count} note{folder.note_count === 1 ? "" : "s"} · {folder.open_assignments} due
                    </span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
      <form onSubmit={(event) => void create(event)} className="border-t border-line p-3">
        <label htmlFor="new-folder" className="sr-only">
          New folder name
        </label>
        <div className="flex gap-2">
          <input
            id="new-folder"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            placeholder="New folder, e.g. OOP"
            className={`${inputClass} h-9`}
          />
          <button type="submit" disabled={!name.trim() || saving} aria-label="Create folder" className={`${button.secondary} h-9 w-9 px-0`}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : <FolderPlus size={15} />}
          </button>
        </div>
        {error && <p className="wrap-anywhere mt-2 text-xs text-danger-fg">{error}</p>}
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------
// One note in the list
// ---------------------------------------------------------------------

const KIND = {
  pdf: { label: "PDF", icon: FileText, tile: "bg-info/12 text-info-fg" },
  text: { label: "Typed note", icon: PenLine, tile: "bg-fg/[0.07] text-fg-soft" },
  summary: { label: "AI study notes", icon: Sparkles, tile: "bg-linear-to-br from-accent to-accent-2 text-on-accent" },
};

function NoteRow({
  note,
  checked,
  onToggle,
  onDelete,
}: {
  note: Note;
  checked: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const kind = KIND[note.kind] ?? KIND.text;
  const Icon = kind.icon;

  return (
    <li className={`flex items-center gap-3 px-4 py-3 transition sm:px-5 ${checked ? "bg-accent/[0.06]" : "hover:bg-fg/[0.02]"}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={!note.has_text}
        onChange={onToggle}
        aria-label={`Select ${note.title} for AI study notes`}
        title={note.has_text ? "Select for AI study notes" : "No readable text (a scanned PDF?)"}
        className="h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
      />
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${kind.tile}`}>
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere line-clamp-2 text-sm font-medium leading-snug text-fg" title={note.title}>
          {note.title}
        </p>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-subtle">
          <span className={note.kind === "summary" ? "font-medium text-accent-fg" : ""}>{kind.label}</span>
          <span>{note.word_count} words</span>
          {note.size_bytes > 0 && note.kind !== "text" && <span>{formatBytes(note.size_bytes)}</span>}
          <span>{formatDate(note.created_at)}</span>
          {!note.has_text && <span className="font-medium text-warning-fg">no text found</span>}
        </p>
      </div>
      <div className="flex shrink-0 items-center">
        <a href={notePdfUrl(note.id)} target="_blank" rel="noreferrer" aria-label={`Open ${note.title} as PDF`} title="Open PDF" className={button.icon}>
          <ExternalLink size={16} />
        </a>
        <a href={notePdfUrl(note.id, true)} aria-label={`Download ${note.title}`} title="Download PDF" className={`${button.icon} hidden sm:inline-flex`}>
          <Download size={16} />
        </a>
        <button type="button" onClick={onDelete} aria-label={`Delete ${note.title}`} title="Delete" className={button.iconDanger}>
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------

function WriteNoteDialog({ folder, onClose, onSaved }: { folder: Folder; onClose: () => void; onSaved: (note: Note) => void }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !content.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      onSaved(await api.createTextNote(folder.id, title.trim(), content));
    } catch (err) {
      setError(errorMessage(err, "Unable to save the note."));
      setSaving(false);
    }
  }

  return (
    <Dialog title="Write a note" description={`Saved in the ${folder.name} folder. You can download it as a PDF later.`} icon={PenLine} busy={saving} onClose={onClose}>
      <form onSubmit={(event) => void save(event)} className="space-y-4">
        <div>
          <label htmlFor="note-title" className="mb-1.5 block text-xs font-medium text-fg-soft">
            Title
          </label>
          <input id="note-title" autoFocus required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lecture 4: Use cases" className={inputClass} />
        </div>
        <div>
          <label htmlFor="note-content" className="mb-1.5 block text-xs font-medium text-fg-soft">
            Note
          </label>
          <textarea
            id="note-content"
            required
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Type or paste your notes here…"
            className={`${inputClass} thin-scroll h-auto min-h-48 resize-y py-2.5 leading-6`}
          />
          <p className="mt-1 text-[11px] text-subtle">{content.trim() ? content.trim().split(/\s+/).length : 0} words</p>
        </div>
        {error && <p role="alert" className="wrap-anywhere rounded-xl border border-danger/30 bg-danger/[0.08] px-3.5 py-2.5 text-sm text-danger-fg">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <button type="button" onClick={onClose} disabled={saving} className={button.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={saving || !title.trim() || !content.trim()} className={button.primary}>
            {saving && <Loader2 size={16} className="animate-spin" />}
            Save note
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function SummarizeDialog({
  folder,
  notes,
  onClose,
  onDone,
}: {
  folder: Folder;
  notes: Note[];
  onClose: () => void;
  onDone: (summary: Note) => void;
}) {
  const [title, setTitle] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [notConfigured, setNotConfigured] = useState(false);
  const words = notes.reduce((sum, n) => sum + n.word_count, 0);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunning(true);
    setError("");
    try {
      onDone(await api.summarize(folder.id, notes.map((n) => n.id), title.trim()));
    } catch (err) {
      setError(errorMessage(err, "The AI couldn't make the study notes."));
      setNotConfigured(err instanceof ApiError && /OPENAI_API_KEY/.test(err.message));
      setRunning(false);
    }
  }

  return (
    <Dialog
      title="Summarize with AI"
      description="The AI reads your notes and writes study notes: an overview, key points, key terms and practice questions, saved as a PDF in this folder."
      icon={Sparkles}
      busy={running}
      onClose={onClose}
    >
      <form onSubmit={(event) => void run(event)} className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-soft">
            From {notes.length} note{notes.length === 1 ? "" : "s"} ({words} words)
          </p>
          <ul className="space-y-1.5">
            {notes.map((note) => (
              <li key={note.id} className="flex items-center gap-2 rounded-lg border border-line bg-raised/60 px-3 py-2 text-xs text-fg-soft">
                <FileText size={13} className="shrink-0 text-subtle" />
                <span className="min-w-0 flex-1 truncate" title={note.title}>
                  {note.title}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <label htmlFor="summary-title" className="mb-1.5 block text-xs font-medium text-fg-soft">
            Title <span className="font-normal text-subtle">(optional, the AI picks one otherwise)</span>
          </label>
          <input id="summary-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${folder.name} midterm revision`} className={inputClass} />
        </div>

        {running && (
          <p className="flex items-center gap-2 rounded-xl border border-accent/25 bg-accent/[0.07] px-3.5 py-2.5 text-sm text-accent-fg">
            <Loader2 size={15} className="shrink-0 animate-spin" />
            Reading your notes and writing study notes… this can take up to a minute.
          </p>
        )}
        {error && (
          <div role="alert" className="wrap-anywhere rounded-xl border border-danger/30 bg-danger/[0.08] px-3.5 py-2.5 text-sm text-danger-fg">
            {error}
            {notConfigured && (
              <p className="mt-1.5 text-xs">
                Create <code className="font-mono">backend/.env</code> with <code className="font-mono">OPENAI_API_KEY=your-key</code>, then restart the backend.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <button type="button" onClick={onClose} disabled={running} className={button.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={running || notes.length === 0} className={button.primary}>
            {running ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {running ? "Writing…" : "Make study notes"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------
// Search all notes = the backend's inverted index (DSA 8)
// ---------------------------------------------------------------------

function SearchNotes({ onOpen }: { onOpen: (hit: SearchHit) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const searched = useMemo(() => query.trim(), [query]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!searched) return;
    setSearching(true);
    setError("");
    try {
      setHits(await api.searchNotes(searched));
    } catch (err) {
      setError(errorMessage(err, "Search failed."));
    } finally {
      setSearching(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={Search}
        title="Search all notes"
        description="Finds notes that contain every word you type, in any folder, ranked by how often the words appear."
        aside={<DsaTag>Inverted index (hash map)</DsaTag>}
      />
      <div className="p-5">
        <form onSubmit={(event) => void search(event)} className="flex gap-2">
          <label htmlFor="note-search" className="sr-only">
            Search notes
          </label>
          <div className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input id="note-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. use case diagram" className={`${inputClass} pl-9`} />
          </div>
          <button type="submit" disabled={searching || !searched} className={button.secondary}>
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            <span className="hidden sm:inline">Search</span>
          </button>
          {hits !== null && (
            <button type="button" onClick={() => { setHits(null); setQuery(""); }} aria-label="Clear search" className={button.icon}>
              <X size={16} />
            </button>
          )}
        </form>

        {error && <p className="wrap-anywhere mt-3 text-sm text-danger-fg">{error}</p>}

        {hits !== null && (
          <div className="mt-4">
            {hits.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
                No note contains all of those words.
              </p>
            ) : (
              <ul className="space-y-2">
                {hits.map((hit) => (
                  <li key={hit.note.id} className="flex items-start gap-3 rounded-xl border border-line bg-raised/50 p-3">
                    <CourseBadge course={hit.folder_name} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="wrap-anywhere text-sm font-medium text-fg">{hit.note.title}</p>
                      <p className="wrap-anywhere mt-0.5 line-clamp-2 text-xs leading-5 text-muted">{hit.snippet}</p>
                      <p className="mt-1 text-[11px] text-subtle">
                        {hit.folder_name} · score {hit.score}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <button type="button" onClick={() => onOpen(hit)} className={`${button.ghost} h-8 px-2.5`}>
                        Folder
                      </button>
                      <a href={notePdfUrl(hit.note.id)} target="_blank" rel="noreferrer" aria-label={`Open ${hit.note.title} as PDF`} className={button.icon}>
                        <ExternalLink size={15} />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
