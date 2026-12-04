// Shared TypeScript types. They mirror the JSON sent by the FastAPI backend
// (see backend/main.py), so every page works with the same shapes.

export type Priority = "High" | "Medium" | "Low";
export type Status = "Pending" | "In Progress" | "Completed";

export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];
export const STATUSES: Status[] = ["Pending", "In Progress", "Completed"];
export const DEPARTMENTS = [
  "Sales",
  "Finance",
  "Warehouse",
  "Inventory",
  "Logistics",
];

/** One task, as returned by GET /tasks */
export type Task = {
  id: number;
  title: string;
  department: string;
  assignee: string;
  priority: Priority;
  status: Status;
  due: string; // "YYYY-MM-DD", free text, or "Not set"
};

/** Body for POST /tasks */
export type NewTaskInput = {
  title: string;
  department: string;
  assignee: string;
  priority: Priority;
  due: string;
};

/** A graph edge: task `before` must be finished before task `after` can start. */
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
  department: string;
};

export type ScheduleResult = {
  algorithm: string;
  total_tasks: number;
  total_dependencies: number;
  execution_order: number[];
  schedule: ScheduleItem[];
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
