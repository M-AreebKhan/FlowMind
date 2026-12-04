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
  Card,
  CardHeader,
  DsaTag,
  EmptyState,
  PageHeader,
  PriorityBadge,
  StatusBadge,
  button,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useDependencies } from "@/lib/dependency-store";
import { timeAgo, useNow } from "@/lib/time";
import type { ActivityHistory, ActivityItem, Task } from "@/lib/types";

// =====================================================================
// DASHBOARD: how FlowMind works, task counts, recent tasks and activity.
// =====================================================================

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

  const counts = useMemo(
    () => ({
      total: tasks.length,
      pending: tasks.filter((task) => task.status === "Pending").length,
      inProgress: tasks.filter((task) => task.status === "In Progress").length,
      completed: tasks.filter((task) => task.status === "Completed").length,
    }),
    [tasks]
  );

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

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your workspace at a glance: how FlowMind works, how far your tasks are, and what changed recently."
      />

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

      <HowItWorks
        taskCount={counts.total}
        openCount={openIds.size}
        connectionCount={connectionCount}
        onAddTask={openNewTask}
      />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total tasks" value={counts.total} hint="Everything" icon={ListTodo} tone="neutral" loading={loading} />
        <StatCard label="Pending" value={counts.pending} hint="Not started yet" icon={Circle} tone="slate" loading={loading} />
        <StatCard label="In progress" value={counts.inProgress} hint="Being worked on" icon={Clock3} tone="violet" loading={loading} />
        <StatCard label="Completed" value={counts.completed} hint="Finished" icon={CheckCircle2} tone="emerald" loading={loading} />
      </div>

      {/* Wide screens: tasks on the left, progress + activity on the right.
          Medium screens: tasks on top, progress + activity side by side below. */}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_370px]">
        <RecentTasks tasks={tasks.slice(0, 6)} loading={loading} onAddTask={openNewTask} />

        <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-1">
          <ProgressCard counts={counts} />
          <ActivityCard history={history} items={latestActivity} error={historyError} now={now} />
        </div>
      </div>
    </>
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
      dsa: [],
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
    <Card>
      <CardHeader
        icon={Workflow}
        title="How FlowMind works"
        description="Three steps from a to-do list to an optimized execution order."
      />
      <ol className="grid gap-px overflow-hidden rounded-b-2xl bg-line md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex flex-col bg-panel p-5">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  step.done ? "bg-emerald-500/15 text-emerald-300" : "bg-violet-500/15 text-violet-300"
                }`}
              >
                {step.done ? <Check size={14} /> : index + 1}
              </span>
              <h3 className="text-sm font-semibold text-white">{step.title}</h3>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">{step.text}</p>
            {step.dsa.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {step.dsa.map((name) => (
                  <DsaTag key={name}>{name}</DsaTag>
                ))}
              </div>
            )}
            <div className="mt-auto pt-5">
              <p className={`text-xs ${step.done ? "text-emerald-300/80" : "text-slate-500"}`}>{step.status}</p>
              <div className="mt-2.5">{step.action}</div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ---------------------------------------------------------------------
// Small cards
// ---------------------------------------------------------------------

const statTones = {
  neutral: "bg-white/[0.06] text-slate-200",
  slate: "bg-slate-400/10 text-slate-300",
  violet: "bg-violet-500/15 text-violet-300",
  emerald: "bg-emerald-500/15 text-emerald-300",
};

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: number;
  hint: string;
  icon: LucideIcon;
  tone: keyof typeof statTones;
  loading: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-3xl font-semibold tabular-nums tracking-tight text-white">
          {loading ? "–" : value}
        </p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${statTones[tone]}`}>
          <Icon size={17} />
        </span>
      </div>
      <p className="mt-3 text-sm font-medium text-slate-300">{label}</p>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
    </Card>
  );
}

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
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-400">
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
            <li key={task.id} className="flex items-center gap-3 px-5 py-3.5">
              <span className="w-9 shrink-0 font-mono text-xs text-slate-500">#{task.id}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-100">{task.title}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {task.department} · {task.assignee}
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

function ProgressCard({
  counts,
}: {
  counts: { total: number; pending: number; inProgress: number; completed: number };
}) {
  const percent = counts.total ? Math.round((counts.completed / counts.total) * 100) : 0;
  const rows = [
    { label: "Completed", value: counts.completed, bar: "bg-emerald-400" },
    { label: "In progress", value: counts.inProgress, bar: "bg-violet-400" },
    { label: "Pending", value: counts.pending, bar: "bg-slate-400" },
  ];

  return (
    <Card>
      <CardHeader icon={CheckCircle2} title="Progress" description="How many tasks are finished." />
      <div className="flex items-center gap-6 p-5">
        <div
          className="relative h-28 w-28 shrink-0 rounded-full"
          style={{
            background: `conic-gradient(#34d399 ${percent * 3.6}deg, rgb(255 255 255 / 0.07) 0deg)`,
          }}
          role="img"
          aria-label={`${percent}% of tasks completed`}
        >
          <div className="absolute inset-[9px] flex flex-col items-center justify-center rounded-full bg-panel">
            <span className="text-2xl font-semibold tabular-nums text-white">{percent}%</span>
            <span className="text-[11px] text-slate-500">completed</span>
          </div>
        </div>

        <ul className="min-w-0 flex-1 space-y-3">
          {rows.map((row) => (
            <li key={row.label}>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">{row.label}</span>
                <span className="font-medium tabular-nums text-slate-200">{row.value}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={`h-full rounded-full ${row.bar}`}
                  style={{ width: `${counts.total ? (row.value / counts.total) * 100 : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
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
        <p className="px-5 py-8 text-center text-sm text-slate-500">{error}</p>
      ) : !history ? (
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-400">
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
        <ol className="space-y-0.5 p-2">
          {items.map((item) => (
            <ActivityRow key={`${item.timestamp}-${item.task_id}-${item.action}`} item={item} now={now} />
          ))}
        </ol>
      )}

      {history && (
        <p className="border-t border-line px-5 py-3 text-[11px] leading-5 text-slate-500">
          {history.total_activities} node{history.total_activities === 1 ? "" : "s"} in the list ·
          append is O(1) thanks to the tail pointer · kept in memory, so it starts empty when the
          backend restarts.
        </p>
      )}
    </Card>
  );
}

function ActivityRow({ item, now }: { item: ActivityItem; now: number }) {
  let Icon: LucideIcon = RefreshCw;
  let tone = "bg-violet-500/15 text-violet-300";
  if (item.action === "Created") {
    Icon = Plus;
    tone = "bg-emerald-500/15 text-emerald-300";
  } else if (item.action === "Deleted") {
    Icon = Trash2;
    tone = "bg-rose-500/15 text-rose-300";
  }

  return (
    <li className="flex items-start gap-3 rounded-xl px-3 py-2.5">
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        <Icon size={14} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-slate-200" title={item.title}>
          {item.title}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {item.action} · #{item.task_id}
          {timeAgo(item.timestamp, now) && ` · ${timeAgo(item.timestamp, now)}`}
        </p>
      </div>
    </li>
  );
}
