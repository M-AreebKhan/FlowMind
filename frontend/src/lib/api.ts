// Every call to the FastAPI backend goes through this file,
// so the backend URL and the error handling live in one place.

import type {
  ActivityHistory,
  BstSearchResult,
  Folder,
  Note,
  SearchHit,
  Dependency,
  NewTaskInput,
  ScheduleResult,
  Status,
  Task,
} from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

/**
 * Error thrown for every failed request.
 * `blockedTaskIds` is filled when the scheduler finds a circular dependency,
 * so the Workflow page can highlight the tasks that are stuck in the loop.
 */
export class ApiError extends Error {
  blockedTaskIds: number[];

  constructor(message: string, blockedTaskIds: number[] = []) {
    super(message);
    this.name = "ApiError";
    this.blockedTaskIds = blockedTaskIds;
  }
}

/** Turn any caught error into text that can be shown to the user. */
export function errorMessage(error: unknown, fallback = "Something went wrong."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Cannot reach the backend. Make sure FastAPI is running on port 8000."
    );
  }

  if (!response.ok) {
    throw await readError(response);
  }

  return (await response.json()) as T;
}

// FastAPI sends errors as { "detail": ... }.
// `detail` is usually a string, but for a circular dependency the backend
// sends { "message": "...", "blocked_task_ids": [..] }.
async function readError(response: Response): Promise<ApiError> {
  try {
    const body = await response.json();
    const detail = body?.detail;

    if (typeof detail === "string") {
      return new ApiError(detail);
    }

    if (detail && typeof detail.message === "string") {
      const ids: number[] = Array.isArray(detail.blocked_task_ids)
        ? detail.blocked_task_ids.filter(Number.isInteger)
        : [];
      return new ApiError(detail.message, ids);
    }

    if (Array.isArray(detail)) {
      // 422 validation errors list every invalid field.
      return new ApiError("Some fields are invalid. Please check the form.");
    }
  } catch {
    // The response was not JSON; use the generic message below.
  }

  return new ApiError(`Request failed (${response.status}).`);
}

export const api = {
  getTasks: () => request<Task[]>("/tasks"),

  createTask: (input: NewTaskInput) =>
    request<Task>("/tasks", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  updateStatus: (id: number, status: Status) =>
    request<Task>(`/tasks/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  deleteTask: (id: number) =>
    request<{ message: string }>(`/tasks/${id}`, { method: "DELETE" }),

  /** DSA: directed graph + Kahn's topological sort + min-heap (backend/algorithms.py) */
  smartSchedule: (dependencies: Dependency[]) =>
    request<ScheduleResult>("/smart-schedule", {
      method: "POST",
      body: JSON.stringify({ dependencies }),
    }),

  /** DSA: singly linked list (backend/algorithms.py -> ActivityLinkedList) */
  getActivity: () => request<ActivityHistory>("/activity-history"),

  /** DSA: binary search tree (backend/algorithms.py -> TaskBST) */
  bstSearch: (id: number) => request<BstSearchResult>(`/bst/search/${id}`),

  // The AI study coach streams its reply, so it has its own helper: lib/chat-stream.ts

  // ---- Course folders and notes ----
  getFolders: () => request<Folder[]>("/folders"),

  createFolder: (name: string) =>
    request<Folder>("/folders", { method: "POST", body: JSON.stringify({ name }) }),

  deleteFolder: (id: number) => request<{ message: string }>(`/folders/${id}`, { method: "DELETE" }),

  getNotes: (folderId: number) => request<Note[]>(`/folders/${folderId}/notes`),

  createTextNote: (folderId: number, title: string, content: string) =>
    request<Note>(`/folders/${folderId}/notes`, { method: "POST", body: JSON.stringify({ title, content }) }),

  /** Upload a PDF. Sent as a form (multipart), not JSON. */
  uploadPdf: async (folderId: number, file: File): Promise<Note> => {
    const form = new FormData();
    form.append("file", file);
    let response: Response;
    try {
      response = await fetch(`${API_URL}/folders/${folderId}/upload`, { method: "POST", body: form });
    } catch {
      throw new ApiError("Cannot reach the backend. Make sure FastAPI is running on port 8000.");
    }
    if (!response.ok) throw await readError(response);
    return (await response.json()) as Note;
  },

  /** AI study notes from some notes in a folder -> a new PDF note (can take up to a minute). */
  summarize: (folderId: number, noteIds: number[], title: string) =>
    request<Note>(`/folders/${folderId}/summaries`, {
      method: "POST",
      body: JSON.stringify({ note_ids: noteIds, title }),
    }),

  deleteNote: (id: number) => request<{ message: string }>(`/notes/${id}`, { method: "DELETE" }),

  /** DSA: inverted index (backend/algorithms.py -> InvertedIndex) */
  searchNotes: (query: string) => request<SearchHit[]>(`/notes/search?q=${encodeURIComponent(query)}`),
};

/** Address of a note's PDF: open it in a new tab, or download it. */
export function notePdfUrl(noteId: number, download = false): string {
  return `${API_URL}/notes/${noteId}/pdf${download ? "?download=true" : ""}`;
}
