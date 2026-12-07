import type { NewTaskInput } from "./types";

/**
 * A ready-made study plan for demos (the "Load sample plan" button).
 *
 * `daysLeft` becomes a real deadline when the plan is loaded.
 * `after` lists the topics (by their position in this list) that must be
 * studied first. These become the prerequisite arrows on the Study Path.
 */
export const SAMPLE_PLAN: (Omit<NewTaskInput, "due"> & { daysLeft: number | null; after: number[] })[] = [
  { title: "Arrays and Strings", course: "DSA", priority: "High", hours: 3, daysLeft: 3, after: [] },
  { title: "Linked Lists", course: "DSA", priority: "Medium", hours: 3, daysLeft: 6, after: [0] },
  { title: "Stacks and Queues", course: "DSA", priority: "Medium", hours: 2, daysLeft: 8, after: [1] },
  { title: "Recursion", course: "DSA", priority: "High", hours: 3, daysLeft: 7, after: [0] },
  { title: "Trees and BST", course: "DSA", priority: "High", hours: 4, daysLeft: 12, after: [3] },
  { title: "Heaps and Priority Queues", course: "DSA", priority: "Medium", hours: 3, daysLeft: 15, after: [4] },
  { title: "Graphs, BFS and DFS", course: "DSA", priority: "High", hours: 4, daysLeft: 18, after: [2, 4] },
  { title: "Topological Sort", course: "DSA", priority: "Medium", hours: 2, daysLeft: 20, after: [6] },
  { title: "Scrum and Jira basics", course: "Software Engineering", priority: "Medium", hours: 2, daysLeft: 5, after: [] },
  { title: "Write user stories", course: "Software Engineering", priority: "Low", hours: 2, daysLeft: null, after: [8] },
];

/** Today + n days as "YYYY-MM-DD" (local time). */
export function dateInDays(days: number, now: Date): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
