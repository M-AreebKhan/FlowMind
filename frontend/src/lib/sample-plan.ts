import type { NewTaskInput } from "./types";

/**
 * Ready-made assignments for demos (the "Load sample assignments" button).
 *
 * `daysLeft` becomes a real deadline when they are loaded.
 * `after` lists the assignments (by their position in this list) that must be
 * finished first. These become the prerequisite arrows on the Plan page.
 */
export const SAMPLE_PLAN: (Omit<NewTaskInput, "due"> & { daysLeft: number | null; after: number[] })[] = [
  { title: "Requirements document", course: "SE", priority: "High", hours: 4, daysLeft: 4, after: [] },
  { title: "Use case diagrams", course: "SE", priority: "Medium", hours: 3, daysLeft: 7, after: [0] },
  { title: "Design document", course: "SE", priority: "High", hours: 5, daysLeft: 11, after: [0, 1] },
  { title: "Final project report", course: "SE", priority: "High", hours: 6, daysLeft: 20, after: [2] },
  { title: "Essay outline: Seerah", course: "ISL", priority: "Medium", hours: 2, daysLeft: 5, after: [] },
  { title: "Seerah essay (1500 words)", course: "ISL", priority: "Medium", hours: 4, daysLeft: 12, after: [4] },
  { title: "Quiz prep: Pillars of Islam", course: "ISL", priority: "Low", hours: 2, daysLeft: 9, after: [] },
  { title: "Lab 5: Linked lists", course: "DSA", priority: "High", hours: 3, daysLeft: 3, after: [] },
  { title: "Lab 6: Stacks and queues", course: "DSA", priority: "Medium", hours: 3, daysLeft: 10, after: [7] },
  { title: "DSA project: graph scheduler", course: "DSA", priority: "High", hours: 8, daysLeft: 22, after: [8] },
];

/** Today + n days as "YYYY-MM-DD" (local time). */
export function dateInDays(days: number, now: Date): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
