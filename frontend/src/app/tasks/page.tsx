"use client";

import { Fragment, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Hash,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
} from "lucide-react";
import { useTasks } from "@/components/TasksProvider";
import {
  Alert,
  Card,
  CardHeader,
  DsaTag,
  EmptyState,
  PageHeader,
  PriorityBadge,
  button,
  statusStyles,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { formatDue, isOverdue, useNow } from "@/lib/time";
import { STATUSES, type BstSearchResult, type Status, type Task } from "@/lib/types";

// =====================================================================
// TASKS: list, filter, change status, delete, and find by ID (BST).
// =====================================================================

type Filter = "All" | Status;
const FILTERS: Filter[] = ["All", ...STATUSES];

export default function TasksPage() {
  const { tasks, loading, loadError, busyTaskId, refresh, updateStatus, deleteTask, openNewTask } =
    useTasks();
  const now = useNow();

  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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
        (!text || `${task.title} ${task.department} ${task.assignee}`.toLowerCase().includes(text))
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
        title="Tasks"
        description="Create tasks, move them from Pending to In progress to Completed, and find any task by its ID."
        actions={
          <>
            <button type="button" onClick={() => void reload()} disabled={refreshing} className={button.secondary}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
              Refresh
            </button>
            <button type="button" onClick={openNewTask} className={button.primary}>
              <Plus size={17} />
              New task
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
          <div className="flex flex-wrap gap-1 rounded-xl bg-raised p-1" aria-label="Filter by status">
            {FILTERS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${
                  filter === name
                    ? "bg-white/[0.09] font-medium text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {name === "In Progress" ? "In progress" : name}
                <span className="text-xs tabular-nums text-slate-500">{counts[name]}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, department or person"
              aria-label="Search tasks"
              className="h-9 w-full rounded-lg border border-line bg-raised pl-9 pr-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-14 text-sm text-slate-400">
            <Loader2 size={17} className="animate-spin" />
            Loading tasks…
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title="No tasks yet"
            description="Tasks are the vertices of your workflow graph. Create one to get started."
            action={
              <button type="button" onClick={openNewTask} className={button.primary}>
                <Plus size={16} />
                Create your first task
              </button>
            }
          />
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No tasks match"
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Task</th>
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Due</th>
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
    <tr id={`task-row-${task.id}`} className={highlighted ? "found-flash" : "transition-colors hover:bg-white/[0.02]"}>
      <td className="px-4 py-3.5 font-mono text-xs text-slate-500">#{task.id}</td>

      <td className="px-4 py-3.5">
        <p className={`font-medium ${done ? "text-slate-400 line-through decoration-slate-600" : "text-slate-100"}`}>
          {task.title}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {task.department} · {task.assignee}
        </p>
      </td>

      <td className="px-4 py-3.5">
        <PriorityBadge priority={task.priority} />
      </td>

      <td className="px-4 py-3.5">
        <div className="flex items-center gap-2">
          <select
            value={task.status}
            disabled={busy}
            onChange={(event) => onStatusChange(event.target.value as Status)}
            aria-label={`Status of ${task.title}`}
            className={`h-8 cursor-pointer rounded-lg py-0 pl-2.5 pr-7 text-xs font-medium outline-none ring-1 ring-inset transition focus:ring-2 focus:ring-violet-400/60 disabled:cursor-wait disabled:opacity-60 ${statusStyles[task.status]}`}
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          {busy && <Loader2 size={14} className="animate-spin text-slate-400" />}
        </div>
      </td>

      <td className="whitespace-nowrap px-4 py-3.5 text-xs">
        <span className={overdue ? "text-rose-300" : "text-slate-400"}>{formatDue(task.due)}</span>
        {overdue && (
          <span className="mt-1 block w-fit rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
            Overdue
          </span>
        )}
      </td>

      <td className="px-4 py-3.5 text-right">
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          aria-label={`Delete ${task.title}`}
          title="Delete task"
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
      setError("Type a task ID: a whole number such as 3.");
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
        title="Find a task by ID"
        description="The backend puts all task IDs in a balanced Binary Search Tree, then walks down from the root: smaller IDs go left, bigger IDs go right."
        aside={<DsaTag>Binary search tree · O(log n)</DsaTag>}
      />

      <div className="p-5">
        <form onSubmit={(event) => void search(event)} className="flex flex-wrap gap-2">
          <label htmlFor={inputId} className="sr-only">
            Task ID
          </label>
          <div className="relative">
            <Hash size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Task ID, e.g. 3"
              className="h-10 w-48 rounded-xl border border-line bg-raised pl-9 pr-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20"
            />
          </div>
          <button type="submit" disabled={searching || !value} className={button.secondary}>
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            Search
          </button>
        </form>

        {result && (
          <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4">
            <p className="text-sm text-emerald-200">
              Found <span className="font-semibold">#{result.task.id} “{result.task.title}”</span> after{" "}
              {result.comparisons} comparison{result.comparisons === 1 ? "" : "s"}.
            </p>

            {/* The search path: at every node we compare and go left or right. */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
              <span className="text-slate-400">Path from the root:</span>
              {result.path.map((key, index) => {
                const isLast = index === result.path.length - 1;
                const direction = result.search_key < key ? "left" : "right";
                return (
                  <Fragment key={key}>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono ${
                        isLast ? "bg-emerald-500/20 text-emerald-200" : "bg-white/[0.06] text-slate-300"
                      }`}
                    >
                      #{key}
                    </span>
                    {!isLast && (
                      <span className="flex items-center gap-1 text-slate-500">
                        {direction}
                        <ArrowRight size={12} />
                      </span>
                    )}
                  </Fragment>
                );
              })}
            </div>

            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              Tree height: {result.tree_height}. Checking a plain list one by one could take up to{" "}
              {taskCount} comparison{taskCount === 1 ? "" : "s"}.
            </p>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-200">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}
