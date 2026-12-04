"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  History,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
import { useTasks } from "@/components/TasksProvider";
import {
  Alert,
  Avatar,
  Card,
  CardHeader,
  DsaTag,
  EmptyState,
  PriorityBadge,
  ProgressBar,
  StatusBadge,
  button,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useDependencies } from "@/lib/dependency-store";
import { isOverdue, timeAgo, useNow } from "@/lib/time";
import type { ActivityHistory, ActivityItem, Task } from "@/lib/types";

// =====================================================================
// DASHBOARD: welcome + progress, task counts, how FlowMind works,
// recent tasks and the activity feed (linked list).
// =====================================================================

type Counts = { total: number; open: number; pending: number; inProgress: number; completed: number; overdue: number };

export default function DashboardPage() {
  const { tasks, loading, loadError, revision, refresh, openNewTask } = useTasks();
  const dependencies = useDependencies();
  const now = useNow();

  const [history, setHistory] = useState<ActivityHistory | null>(null);
  const [historyError, setHistoryError] = useState("");

  // DSA 1 (Linked List): read the activity history from the backend.
  // Runs again after every task change, because `revision` goes up.
  useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      try {
        const data = await api.getActivity();
        if (!cancelled) {
          setHistory(data);
          setHistoryError("");
        }
      } catch (error) {
        if (!cancelled) setHistoryError(errorMessage(error, "Unable to load activity."));
      }
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const counts = useMemo<Counts>(() => {
    const result = { total: tasks.length, open: 0, pending: 0, inProgress: 0, completed: 0, overdue: 0 };
    for (const task of tasks) {
      if (task.status === "Pending") result.pending += 1;
      if (task.status === "In Progress") result.inProgress += 1;
      if (task.status === "Completed") result.completed += 1;
      if (isOverdue(task, now)) result.overdue += 1;
    }
    result.open = result.total - result.completed;
    return result;
  }, [tasks, now]);

  // Connections count only when both tasks are still open (same rule as the Workflow page).
  const openIds = useMemo(
    () => new Set(tasks.filter((task) => task.status !== "Completed").map((task) => task.id)),
    [tasks]
  );
  const connectionCount = dependencies.filter(
    (dep) => openIds.has(dep.before) && openIds.has(dep.after)
  ).length;

  // The linked list is stored oldest -> newest; show the newest first.
  const latestActivity = history ? [...history.activities].reverse().slice(0, 7) : [];
  const share = (value: number) => (counts.total ? (value / counts.total) * 100 : 0);

  return (
    <>
      {loadError && (
        <Alert
          tone="error"
          title="The backend is not reachable"
          className="mb-6"
          action={
            <button type="button" onClick={() => void refresh()} className={button.secondary}>
              <RefreshCw size={15} />
              Retry
            </button>
          }
        >
          {loadError}
        </Alert>
      )}

      <Hero counts={counts} loading={loading} now={now} onAddTask={openNewTask} />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total tasks" value={counts.total} hint="Everything" icon={ListTodo} tone="brand" share={100} loading={loading} />
        <StatCard label="Pending" value={counts.pending} hint="Not started yet" icon={Circle} tone="neutral" share={share(counts.pending)} loading={loading} />
        <StatCard label="In progress" value={counts.inProgress} hint="Being worked on" icon={Clock3} tone="accent" share={share(counts.inProgress)} loading={loading} />
        <StatCard label="Completed" value={counts.completed} hint="Finished" icon={CheckCircle2} tone="success" share={share(counts.completed)} loading={loading} />
      </div>

      <HowItWorks
        taskCount={counts.total}
        openCount={counts.open}
        connectionCount={connectionCount}
        onAddTask={openNewTask}
      />

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <RecentTasks tasks={tasks.slice(0, 6)} loading={loading} onAddTask={openNewTask} />
        <ActivityCard history={history} items={latestActivity} error={historyError} now={now} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Hero: welcome message, quick summary and a big progress ring
// ---------------------------------------------------------------------

function Hero({
  counts,
  loading,
  now,
  onAddTask,
}: {
  counts: Counts;
  loading: boolean;
  now: number;
  onAddTask: () => void;
}) {
  const percent = counts.total ? Math.round((counts.completed / counts.total) * 100) : 0;
  const today = now
    ? new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
    : "Your workspace";

  let headline = "Let's plan your first workflow";
  if (loading) headline = "Loading your workspace…";
  else if (counts.total > 0 && counts.open === 0) headline = "Everything is done. Great work!";
  else if (counts.open > 0) headline = `You have ${counts.open} open task${counts.open === 1 ? "" : "s"}`;

  return (
    <section className="fade-up relative overflow-hidden rounded-3xl border border-line bg-panel/85 p-6 shadow-sm backdrop-blur-sm sm:p-8">
      {/* Soft gradient shapes in the theme colours */}
      <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-linear-to-br from-accent to-accent-2 opacity-25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-56 w-56 rounded-full bg-accent-2 opacity-10 blur-3xl" />

      <div className="relative grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-fg">{today}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{headline}</h1>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted">
            Add tasks, connect them in the order they must happen, and FlowMind uses graph algorithms to
            plan the best order to do them in.
          </p>

          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <HeroChip label="In progress" value={counts.inProgress} className="bg-accent/12 text-accent-fg" />
            <HeroChip label="Completed" value={counts.completed} className="bg-success/12 text-success-fg" />
            <HeroChip
              label="Overdue"
              value={counts.overdue}
              className={counts.overdue ? "bg-danger/12 text-danger-fg" : "bg-fg/[0.06] text-muted"}
            />
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" onClick={onAddTask} className={button.primary}>
              <Plus size={17} />
              New task
            </button>
            <Link href="/workflow" className={button.secondary}>
              <Sparkles size={16} />
              Plan my workflow
            </Link>
          </div>
        </div>

        <ProgressRing percent={percent} done={counts.completed} total={counts.total} />
      </div>
    </section>
  );
}

function HeroChip({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium ${className}`}>
      <span className="tabular-nums">{value}</span> {label}
    </span>
  );
}

/** Circle that fills up (in the theme gradient) as tasks are completed. */
function ProgressRing({ percent, done, total }: { percent: number; done: number; total: number }) {
  return (
    <div className="mx-auto flex flex-col items-center md:mx-0">
      <div
        className="relative h-40 w-40 rounded-full p-[12px]"
        style={{
          background: `conic-gradient(var(--accent), var(--accent-2) ${percent}%, color-mix(in oklab, var(--fg) 8%, transparent) ${percent}%)`,
        }}
        role="img"
        aria-label={`${percent}% of tasks completed`}
      >
        <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-panel">
          <span className="text-3xl font-semibold tabular-nums tracking-tight text-fg">{percent}%</span>
          <span className="text-xs text-muted">completed</span>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        <span className="font-semibold tabular-nums text-fg">{done}</span> of{" "}
        <span className="tabular-nums">{total}</span> tasks finished
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------
// Stat cards
// ---------------------------------------------------------------------

const statTones = {
  brand: { tile: "bg-linear-to-br from-accent to-accent-2 text-on-accent shadow-md shadow-accent/30", bar: "accent" },
  neutral: { tile: "bg-fg/[0.07] text-fg-soft", bar: "muted" },
  accent: { tile: "bg-accent/15 text-accent-fg", bar: "accent" },
  success: { tile: "bg-success/15 text-success-fg", bar: "success" },
} as const;

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  share,
  loading,
}: {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  tone: keyof typeof statTones;
  share: number;
  loading: boolean;
}) {
  const style = statTones[tone];

  return (
    <Card className="group p-5 transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-3xl font-semibold tabular-nums tracking-tight text-fg">
          {loading ? "–" : value}
        </p>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.tile}`}>
          <Icon size={18} />
        </span>
      </div>
      <p className="mt-3 truncate text-sm font-medium text-fg-soft">{label}</p>
      <p className="mt-0.5 truncate text-xs text-subtle">{hint}</p>
      <div className="mt-4">
        <ProgressBar value={loading ? 0 : share} tone={style.bar} />
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------
// "How FlowMind works": the three steps of the app, with live progress.
// ---------------------------------------------------------------------

function HowItWorks({
  taskCount,
  openCount,
  connectionCount,
  onAddTask,
}: {
  taskCount: number;
  openCount: number;
  connectionCount: number;
  onAddTask: () => void;
}) {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const steps = [
    {
      title: "Add your tasks",
      text: "Give every task a priority: High, Medium or Low.",
      status: taskCount ? `${plural(taskCount, "task")} added` : "No tasks yet",
      done: taskCount > 0,
      dsa: [] as string[],
      action: (
        <button type="button" onClick={onAddTask} className={`${button.secondary} h-9 px-3`}>
          <Plus size={15} />
          Add task
        </button>
      ),
    },
    {
      title: "Connect them",
      text: "Draw arrows for “this must happen before that”.",
      status: connectionCount ? plural(connectionCount, "connection") : "No connections yet",
      done: connectionCount > 0,
      dsa: ["Directed graph"],
      action: (
        <Link href="/workflow" className={`${button.secondary} h-9 px-3`}>
          Open workflow
          <ArrowRight size={15} />
        </Link>
      ),
    },
    {
      title: "Generate the plan",
      text: "FlowMind orders your tasks: prerequisites first, then by priority.",
      status: openCount ? `${plural(openCount, "open task")} to plan` : "Needs open tasks",
      done: false,
      dsa: ["Topological sort", "Min-heap"],
      action: (
        <Link href="/workflow#generate" className={`${button.primary} h-9 px-3`}>
          <Sparkles size={15} />
          Plan
        </Link>
      ),
    },
  ];

  return (
    <Card className="mt-6">
      <CardHeader
        icon={Workflow}
        title="How FlowMind works"
        description="Three steps from a to-do list to an optimized execution order."
      />
      {/* Three columns only when there is room (lg); stacked on tablets and phones. */}
      <ol className="grid gap-px overflow-hidden rounded-b-2xl bg-line lg:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex min-w-0 flex-col bg-panel p-5">
            {/* Coloured line on top: gradient when the step is done */}
            <span
              className={`absolute inset-x-0 top-0 h-0.5 ${step.done ? "bg-linear-to-r from-accent to-accent-2" : "bg-transparent"}`}
            />
            <div className="flex items-center gap-3">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  step.done
                    ? "bg-linear-to-br from-accent to-accent-2 text-on-accent shadow-md shadow-accent/30"
                    : "bg-fg/[0.06] text-fg-soft ring-1 ring-line-strong"
                }`}
              >
                {step.done ? <Check size={15} strokeWidth={3} /> : index + 1}
              </span>
              <h3 className="min-w-0 truncate text-sm font-semibold text-fg">{step.title}</h3>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted">{step.text}</p>
            {step.dsa.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {step.dsa.map((name) => (
                  <DsaTag key={name}>{name}</DsaTag>
                ))}
              </div>
            )}
            <div className="mt-auto pt-5">
              <p className={`text-xs ${step.done ? "font-medium text-success-fg" : "text-subtle"}`}>{step.status}</p>
              <div className="mt-2.5">{step.action}</div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ---------------------------------------------------------------------
// Recent tasks
// ---------------------------------------------------------------------

function RecentTasks({
  tasks,
  loading,
  onAddTask,
}: {
  tasks: Task[];
  loading: boolean;
  onAddTask: () => void;
}) {
  return (
    <Card>
      <CardHeader
        icon={ListTodo}
        title="Recent tasks"
        description="The newest tasks in your workspace."
        aside={
          <Link href="/tasks" className={button.ghost}>
            View all
            <ArrowRight size={15} />
          </Link>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted">
          <Loader2 size={17} className="animate-spin" />
          Loading tasks…
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="No tasks yet"
          description="Create your first task to get started."
          action={
            <button type="button" onClick={onAddTask} className={button.primary}>
              <Plus size={16} />
              New task
            </button>
          }
        />
      ) : (
        <ul className="divide-y divide-line">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-fg/[0.02]">
              <Avatar name={task.assignee} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg" title={task.title}>
                  {task.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-subtle">
                  #{task.id} · {task.department} · {task.assignee}
                </p>
              </div>
              <div className="hidden sm:block">
                <PriorityBadge priority={task.priority} />
              </div>
              <StatusBadge status={task.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------
// Activity feed = the backend's singly linked list (DSA 1)
// ---------------------------------------------------------------------

function ActivityCard({
  history,
  items,
  error,
  now,
}: {
  history: ActivityHistory | null;
  items: ActivityItem[];
  error: string;
  now: number;
}) {
  return (
    <Card>
      <CardHeader
        icon={History}
        title="Recent activity"
        description="Every change becomes a node in a linked list."
        aside={<DsaTag>Linked list</DsaTag>}
      />

      {error ? (
        <p className="px-5 py-8 text-center text-sm text-muted">{error}</p>
      ) : !history ? (
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted">
          <Loader2 size={17} className="animate-spin" />
          Loading activity…
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={History}
          title="No activity yet"
          description="Create, update or delete a task and it will show up here."
        />
      ) : (
        // A timeline: the vertical line links the nodes, like the "next" pointers of a linked list.
        <ol className="relative px-5 py-4">
          <span className="absolute bottom-6 left-[34px] top-6 w-px bg-line-strong" aria-hidden="true" />
          {items.map((item) => (
            <ActivityRow key={`${item.timestamp}-${item.task_id}-${item.action}`} item={item} now={now} />
          ))}
        </ol>
      )}

      {history && (
        <p className="border-t border-line px-5 py-3 text-[11px] leading-5 text-subtle">
          {history.total_activities} node{history.total_activities === 1 ? "" : "s"} in the list · append is
          O(1) thanks to the tail pointer · kept in memory, so it starts empty when the backend restarts.
        </p>
      )}
    </Card>
  );
}

function ActivityRow({ item, now }: { item: ActivityItem; now: number }) {
  let Icon: LucideIcon = RefreshCw;
  let tone = "bg-accent/15 text-accent-fg";
  if (item.action === "Created") {
    Icon = Plus;
    tone = "bg-success/15 text-success-fg";
  } else if (item.action === "Deleted") {
    Icon = Trash2;
    tone = "bg-danger/15 text-danger-fg";
  }
  const when = timeAgo(item.timestamp, now);

  return (
    <li className="relative flex items-start gap-3 py-2">
      <span className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-panel ${tone}`}>
        <Icon size={13} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-fg" title={item.title}>
          {item.title}
        </p>
        <p className="mt-0.5 truncate text-xs text-subtle">
          {item.action} · #{item.task_id}
          {when && ` · ${when}`}
        </p>
      </div>
    </li>
  );
}
