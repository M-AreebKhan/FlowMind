// Shared TypeScript types. They mirror the JSON sent by the FastAPI backend
// (see backend/main.py), so every page works with the same shapes.
//
// FlowMind is a planner: a "task" is one assignment.

export type Priority = "High" | "Medium" | "Low";
export type Status = "Pending" | "In Progress" | "Completed";

export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];
export const STATUSES: Status[] = ["Pending", "In Progress", "Completed"];

/** Words shown for each status. The backend keeps the original values. */
export const STATUS_LABEL: Record<Status, string> = {
  Pending: "To do",
  "In Progress": "In progress",
  Completed: "Submitted",
};

/** Shown in the "Course" box before the course folders have loaded. */
export const COURSE_SUGGESTIONS = ["SE", "ISL", "DSA"];

/** One assignment, as returned by GET /tasks */
export type Task = {
  id: number;
  title: string;
  course: string;
  priority: Priority;
  status: Status;
  hours: number; // work hours needed
  due: string; // deadline "YYYY-MM-DD", free text, or "Not set"
};

/** Body for POST /tasks */
export type NewTaskInput = {
  title: string;
  course: string;
  priority: Priority;
  hours: number;
  due: string;
};

/** A prerequisite edge: assignment `before` must be finished before assignment `after`. */
export type Dependency = {
  before: number;
  after: number;
};

/** One step of the plan returned by POST /smart-schedule */
export type ScheduleItem = {
  order: number;
  id: number;
  title: string;
  priority: Priority;
  course: string;
  hours: number;
  due: string;
  start_hour: number; // hours of work before this assignment starts
  finish_hour: number;
  on_critical_path: boolean;
};

export type ScheduleResult = {
  algorithm: string;
  total_tasks: number;
  total_dependencies: number;
  total_hours: number;
  execution_order: number[];
  schedule: ScheduleItem[];
  critical_path: number[]; // longest prerequisite chain (assignment IDs)
  critical_hours: number;
  complexity: string;
};

/** One node of the backend linked list (GET /activity-history) */
export type ActivityItem = {
  action: string; // "Created", "Status changed to ...", "Deleted"
  task_id: number;
  title: string;
  timestamp: string; // ISO date string
};

export type ActivityHistory = {
  data_structure: string;
  total_activities: number;
  activities: ActivityItem[]; // oldest first (head -> tail)
};

/** Result of GET /bst/search/{id} */
export type BstSearchResult = {
  data_structure: string;
  search_key: number;
  found: boolean;
  task: Task;
  path: number[]; // IDs compared on the way down the tree
  comparisons: number;
  tree_height: number;
};

/** One message in the AI study assistant chat */
export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

// ---------------------------------------------------------------------
// Course folders and notes (Notes page)
// ---------------------------------------------------------------------

/** A course folder, as returned by GET /folders */
export type Folder = {
  id: number;
  name: string;
  note_count: number;
  open_assignments: number; // assignments of this course that are not submitted yet
};

export type NoteKind = "pdf" | "text" | "summary";

/** A note in a folder (GET /folders/{id}/notes). The PDF itself is at /notes/{id}/pdf */
export type Note = {
  id: number;
  folder_id: number;
  title: string;
  kind: NoteKind; // uploaded PDF, typed note, or AI study notes
  file_name: string | null;
  size_bytes: number;
  word_count: number;
  has_text: boolean; // false for a scanned PDF (no text to summarize)
  source_ids: number[]; // AI study notes: the notes they were made from
  created_at: string;
};

/** One result of GET /notes/search (DSA: inverted index) */
export type SearchHit = {
  note: Note;
  folder_name: string;
  score: number;
  snippet: string;
};
