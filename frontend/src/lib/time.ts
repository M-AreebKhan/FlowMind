import { useSyncExternalStore } from "react";
import type { Task } from "./types";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// ---------------------------------------------------------------------------
// useNow(): the current time, rounded to the minute.
// Components re-render about once a minute, so labels like "5 min ago" and
// "Overdue" stay correct. (Reading the clock directly while rendering is
// impure, which React's lint rules do not allow.)
// ---------------------------------------------------------------------------

function subscribe(onTick: () => void) {
  const timer = window.setInterval(onTick, 30_000);
  return () => window.clearInterval(timer);
}

function currentMinute() {
  return Math.floor(Date.now() / MINUTE) * MINUTE;
}

/** Returns 0 on the server, where the real time is not used. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, currentMinute, () => 0);
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

/** "2026-12-05" -> Date (local time). Anything else -> null. */
function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "2026-12-05" -> "Dec 5, 2026". Free text such as "Friday" is shown as it is. */
export function formatDue(due: string): string {
  if (!due || due === "Not set") return "—";

  const date = parseDay(due);
  if (!date) return due;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** True when the due day is over and the task is still not completed. */
export function isOverdue(task: Task, now: number): boolean {
  if (!now || task.status === "Completed") return false;

  const date = parseDay(task.due);
  return date !== null && date.getTime() + DAY <= now;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago" */
export function timeAgo(isoTimestamp: string, now: number): string {
  const time = Date.parse(isoTimestamp);
  if (Number.isNaN(time) || !now) return "";

  const minutes = Math.floor((now - time) / MINUTE);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;

  return `${Math.floor(hours / 24)} d ago`;
}
