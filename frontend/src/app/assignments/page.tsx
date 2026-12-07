"use client";

import { Fragment, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Hash,
  BookOpen,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useTasks } from "@/components/TasksProvider";
import {
  Alert,
  Card,
  CourseBadge,
  CardHeader,
  DsaTag,
  EmptyState,
  PRIORITY_COLOR,
  PageHeader,
  PriorityBadge,
  button,
  formatHours,
  inputClass,
  statusStyles,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { formatDue, isOverdue, useNow } from "@/lib/time";
import { STATUSES, STATUS_LABEL, type BstSearchResult, type Status, type Task } from "@/lib/types";

// =====================================================================
// ASSIGNMENTS: list, filter, change status, delete, and find by ID (BST).
// =====================================================================

type Filter = "All" | Status;
const FILTERS: Filter[] = ["All", ...STATUSES];

export default function AssignmentsPage() {
  const { tasks, loading, loadError, busyTaskId, refresh, updateStatus, deleteTask, openNewTask, loadSamplePlan } =
    useTasks();
  const now = useNow();

  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { All: tasks.length, Pending: 0, "In Progress": 0, Completed: 0 };
    for (const task of tasks) result[task.status] += 1;
    return result;
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const text = query.trim().toLowerCase();
    return tasks.filter(
      (task) =>
        (filter === "All" || task.status === filter) &&
        (!text || `${task.title} ${task.course}`.toLowerCase().includes(text))
    );
  }, [tasks, filter, query]);

  // Scroll to the task found by the BST search; the highlight fades after 4 seconds.
  useEffect(() => {
    if (highlightId === null) return;
    document
      .getElementById(`task-row-${highlightId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setHighlightId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  function showFoundTask(task: Task) {
    setFilter("All"); // make sure the row is not hidden by a filter
    setQuery("");
    setHighlightId(task.id);
  }

  async function reload() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <>
      <PageHeader
        eyebrow="Plan"
        title="Assignments"
        description="All your assignments in one place. Mark them In progress or Submitted, and find any assignment by its ID."
        actions={
          <>
            <button type="button" onClick={() => void reload()} disabled={refreshing} className={button.secondary}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
              Refresh
            </button>
            <button type="button" onClick={openNewTask} className={button.primary}>
              <Plus size={17} />
              New assignment
            </button>
          </>
        }
      />

      {loadError && (
        <Alert tone="error" title="The backend is not reachable" className="mb-6">
          {loadError}
        </Alert>
      )}

      <FindById taskCount={tasks.length} onFound={showFoundTask} />

      <Card className="mt-6 overflow-hidden">
        {/* Toolbar: status filter + text search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3 sm:px-4">
          <div className="flex max-w-full flex-wrap gap-1 rounded-xl bg-raised p-1" aria-label="Filter by status">
            {FILTERS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${
                  filter === name
                    ? "bg-panel font-medium text-fg shadow-sm ring-1 ring-line"
                    : "text-muted hover:text-fg"
                }`}
              >
                {name === "All" ? "All" : STATUS_LABEL[name]}
                <span
                  className={`rounded-md px-1.5 text-xs tabular-nums ${
                    filter === name ? "bg-accent/15 text-accent-fg" : "text-subtle"
                  }`}
                >
                  {counts[name]}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search assignment or course"
              aria-label="Search assignments"
              className={`${inputClass} h-9 pl-9`}
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-14 text-sm text-muted">
            <Loader2 size={17} className="animate-spin" />
            Loading assignments…
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No assignments yet"
            description="Assignments are the vertices of your plan graph. Add your own, or load the sample assignments."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={loadingSample}
                  onClick={async () => {
                    setLoadingSample(true);
                    await loadSamplePlan();
                    setLoadingSample(false);
                  }}
                  className={button.primary}
                >
                  {loadingSample ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  Load sample assignments
                </button>
                <button type="button" onClick={openNewTask} className={button.secondary}>
                  <Plus size={16} />
                  Add an assignment
                </button>
              </div>
            }
          />
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No assignments match"
            description="Try another status filter or search word."
            action={
              <button
                type="button"
                onClick={() => {
                  setFilter("All");
                  setQuery("");
                }}
                className={button.secondary}
              >
                Clear filters
              </button>
            }
          />
        ) : (
          // Wide tables scroll sideways inside the card, never the whole page.
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[740px] table-fixed text-left text-sm">
              <colgroup>
                <col className="w-14" />
                <col />
                <col className="w-28" />
                <col className="w-20" />
                <col className="w-36" />
                <col className="w-32" />
                <col className="w-14" />
              </colgroup>
              <thead className="bg-fg/[0.02] text-[11px] uppercase tracking-wider text-subtle">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Assignment</th>
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium">Hours</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Deadline</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    busy={busyTaskId === task.id}
                    highlighted={highlightId === task.id}
                    overdue={isOverdue(task, now)}
                    onStatusChange={(status) => void updateStatus(task, status)}
                    onDelete={() => void deleteTask(task)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------
// One table row
// ---------------------------------------------------------------------

function TaskRow({
  task,
  busy,
  highlighted,
  overdue,
  onStatusChange,
  onDelete,
}: {
  task: Task;
  busy: boolean;
  highlighted: boolean;
  overdue: boolean;
  onStatusChange: (status: Status) => void;
  onDelete: () => void;
}) {
  const done = task.status === "Completed";

  return (
    <tr
      id={`task-row-${task.id}`}
      className={highlighted ? "found-flash" : "transition-colors hover:bg-fg/[0.025]"}
    >
      {/* The coloured stripe on the left shows the priority */}
      <td
        className="px-4 py-3.5 align-top font-mono text-xs text-subtle"
        style={{ boxShadow: `inset 3px 0 0 ${PRIORITY_COLOR[task.priority]}` }}
      >
        <span className="leading-8">#{task.id}</span>
      </td>

      <td className="px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <CourseBadge course={task.course} />
          <div className="min-w-0">
            <p
              title={task.title}
              className={`wrap-anywhere line-clamp-2 font-medium leading-snug ${
                done ? "text-muted line-through decoration-subtle" : "text-fg"
              }`}
            >
              {task.title}
            </p>
            <p className="mt-0.5 truncate text-xs text-subtle" title={task.course}>
              {task.course}
            </p>
          </div>
        </div>
      </td>

      <td className="px-4 py-3.5">
        <PriorityBadge priority={task.priority} />
      </td>

      <td className="px-4 py-3.5 text-xs font-medium tabular-nums text-fg-soft">{formatHours(task.hours)}</td>

      <td className="px-4 py-3.5">
        <div className="flex items-center gap-2">
          <select
            value={task.status}
            disabled={busy}
            onChange={(event) => onStatusChange(event.target.value as Status)}
            aria-label={`Status of ${task.title}`}
            className={`h-8 w-full min-w-0 cursor-pointer rounded-lg py-0 pl-2.5 pr-7 text-xs font-medium outline-none ring-1 ring-inset transition focus:ring-2 focus:ring-accent/60 disabled:cursor-wait disabled:opacity-60 ${statusStyles[task.status]}`}
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </select>
          {busy && <Loader2 size={14} className="shrink-0 animate-spin text-muted" />}
        </div>
      </td>

      <td className="px-4 py-3.5 text-xs">
        <span className={`block truncate ${overdue ? "font-medium text-danger-fg" : "text-muted"}`} title={task.due}>
          {formatDue(task.due)}
        </span>
        {overdue && (
          <span className="mt-1 block w-fit rounded-md bg-danger/12 px-1.5 py-0.5 text-[10px] font-semibold text-danger-fg">
            Overdue
          </span>
        )}
      </td>

      <td className="px-3 py-3.5 text-right">
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          aria-label={`Delete ${task.title}`}
          title="Delete assignment"
          className={button.iconDanger}
        >
          <Trash2 size={16} />
        </button>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------
// Find by ID = the backend's Binary Search Tree (DSA 2)
// ---------------------------------------------------------------------

function FindById({ taskCount, onFound }: { taskCount: number; onFound: (task: Task) => void }) {
  const [value, setValue] = useState("");
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<BstSearchResult | null>(null);
  const [error, setError] = useState("");
  const inputId = useId();

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const id = Number(value);
    if (!Number.isInteger(id) || id < 1) {
      setResult(null);
      setError("Type an assignment ID: a whole number such as 3.");
      return;
    }

    setSearching(true);
    setError("");
    setResult(null);

    try {
      const data = await api.bstSearch(id);
      setResult(data);
      onFound(data.task);
    } catch (err) {
      setError(errorMessage(err, "Search failed."));
    } finally {
      setSearching(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={Hash}
        title="Find an assignment by ID"
        description="The backend puts all assignment IDs in a balanced Binary Search Tree, then walks down from the root: smaller IDs go left, bigger IDs go right."
        aside={<DsaTag>Binary search tree · O(log n)</DsaTag>}
      />

      <div className="p-5">
        <form onSubmit={(event) => void search(event)} className="flex flex-wrap gap-2">
          <label htmlFor={inputId} className="sr-only">
            Assignment ID
          </label>
          <div className="relative w-full min-w-0 sm:w-52">
            <Hash size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Assignment ID, e.g. 3"
              className={`${inputClass} pl-9`}
            />
          </div>
          <button type="submit" disabled={searching || !value} className={button.secondary}>
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            Search
          </button>
        </form>

        {result && (
          <div className="fade-up mt-4 rounded-xl border border-success/30 bg-success/[0.07] p-4">
            <p className="wrap-anywhere text-sm text-success-fg">
              Found <span className="font-semibold">#{result.task.id} “{result.task.title}”</span> after{" "}
              {result.comparisons} comparison{result.comparisons === 1 ? "" : "s"}.
            </p>

            {/* The search path: at every node we compare and go left or right. */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
              <span className="text-muted">Path from the root:</span>
              {result.path.map((key, index) => {
                const isLast = index === result.path.length - 1;
                const direction = result.search_key < key ? "left" : "right";
                return (
                  <Fragment key={key}>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono font-medium ${
                        isLast
                          ? "bg-success/20 text-success-fg ring-1 ring-success/40"
                          : "bg-fg/[0.07] text-fg-soft"
                      }`}
                    >
                      #{key}
                    </span>
                    {!isLast && (
                      <span className="flex items-center gap-1 text-subtle">
                        {direction}
                        <ArrowRight size={12} />
                      </span>
                    )}
                  </Fragment>
                );
              })}
            </div>

            <p className="mt-3 text-[11px] leading-5 text-subtle">
              Tree height: {result.tree_height}. Checking a plain list one by one could take up to{" "}
              {taskCount} comparison{taskCount === 1 ? "" : "s"}.
            </p>
          </div>
        )}

        {error && (
          <p className="wrap-anywhere mt-4 rounded-xl border border-warning/30 bg-warning/[0.08] px-4 py-3 text-sm text-warning-fg">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}
