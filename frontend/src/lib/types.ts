// Shared TypeScript types. They mirror the JSON sent by the FastAPI backend
// (see backend/main.py), so every page works with the same shapes.
//
// FlowMind is a study planner: a "task" is one study topic.

export type Priority = "High" | "Medium" | "Low";
export type Status = "Pending" | "In Progress" | "Completed";

export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];
export const STATUSES: Status[] = ["Pending", "In Progress", "Completed"];

/** Words shown for each status. The backend keeps the original values. */
export const STATUS_LABEL: Record<Status, string> = {
  Pending: "Not started",
  "In Progress": "Studying",
  Completed: "Done",
};

/** Suggestions in the "Course" box. Any other course name can be typed too. */
export const COURSE_SUGGESTIONS = [
  "DSA",
  "Software Engineering",
  "OOP",
  "Database Systems",
  "Calculus",
  "Communication Skills",
];

/** One study topic, as returned by GET /tasks */
export type Task = {
  id: number;
  title: string;
  course: string;
  priority: Priority;
  status: Status;
  hours: number; // study hours needed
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

/** A prerequisite edge: topic `before` must be studied before topic `after`. */
export type Dependency = {
  before: number;
  after: number;
};

/** One step of the study plan returned by POST /smart-schedule */
export type ScheduleItem = {
  order: number;
  id: number;
  title: string;
  priority: Priority;
  course: string;
  hours: number;
  due: string;
  start_hour: number; // hours of study before this topic starts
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
  critical_path: number[]; // longest prerequisite chain (topic IDs)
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
