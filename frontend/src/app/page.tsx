"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Flame,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Route,
  Sparkles,
  Timer,
  Trash2,
} from "lucide-react";
import { useTasks } from "@/components/TasksProvider";
import {
  Alert,
  Card,
  CardHeader,
  CourseBadge,
  DsaTag,
  EmptyState,
  ProgressBar,
  button,
  formatHours,
} from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useDependencies } from "@/lib/dependency-store";
import { formatDue, isOverdue, timeAgo, useNow } from "@/lib/time";
import type { ActivityHistory, ActivityItem, ScheduleItem, Task } from "@/lib/types";

// =====================================================================
// TODAY: what to do next (from the scheduler's min-heap), progress,
// work hours left, how FlowMind works and the activity feed.
// =====================================================================

const WEEK = 7 * 24 * 60 * 60 * 1000;

type Counts = {
  total: number;
  open: number;
  inProgress: number;
  done: number;
  overdue: number;
  dueThisWeek: number;
  hoursTotal: number;
  hoursLeft: number;
};

export default function TodayPage() {
  const { tasks, loading, loadError, revision, refresh, openNewTask, loadSamplePlan } = useTasks();
  const savedDependencies = useDependencies();
  const now = useNow();

  const [history, setHistory] = useState<ActivityHistory | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [plan, setPlan] = useState<ScheduleItem[] | null>(null);
  const [planError, setPlanError] = useState("");
  const [loadingSample, setLoadingSample] = useState(false);

  const counts = useMemo<Counts>(() => {
    const result: Counts = { total: tasks.length, open: 0, inProgress: 0, done: 0, overdue: 0, dueThisWeek: 0, hoursTotal: 0, hoursLeft: 0 };
    for (const task of tasks) {
      result.hoursTotal += task.hours;
      if (task.status === "Completed") {
        result.done += 1;
        continue;
      }
      result.open += 1;
      result.hoursLeft += task.hours;
      if (task.status === "In Progress") result.inProgress += 1;
      if (isOverdue(task, now)) result.overdue += 1;
      const due = Date.parse(`${task.due}T23:59:59`);
      if (now && !Number.isNaN(due) && due >= now && due - now <= WEEK) result.dueThisWeek += 1;
    }
    return result;
  }, [tasks, now]);

  // Prerequisites between assignments that are both still open (same rule as the Plan page).
  const planKey = useMemo(() => {
    const openIds = new Set(tasks.filter((task) => task.status !== "Completed").map((task) => task.id));
    return JSON.stringify(savedDependencies.filter((dep) => openIds.has(dep.before) && openIds.has(dep.after)));
  }, [tasks, savedDependencies]);
  const prerequisiteCount = (JSON.parse(planKey) as unknown[]).length;

  // DSA 1 (Linked List): the activity history. Reloads after every change.
  useEffect(() => {
    let cancelled = false;
    api
      .getActivity()
      .then((data) => {
        if (!cancelled) {
          setHistory(data);
          setHistoryError("");
        }
      })
      .catch((error) => {
        if (!cancelled) setHistoryError(errorMessage(error, "Unable to load activity."));
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);

  // DSA 4-7 (graph + Kahn + min-heap): ask the scheduler for the plan,
  // then show its first few assignments as "Do next".
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    api
      .smartSchedule(JSON.parse(planKey))
      .then((result) => {
        if (!cancelled) {
          setPlan(result.schedule);
          setPlanError("");
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setPlan(null);
        setPlanError(
          error instanceof ApiError && error.blockedTaskIds.length > 0
            ? "Your prerequisites contain a loop, so no plan is possible. Fix it on the Plan page."
            : errorMessage(error, "Unable to build the plan.")
        );
      });
    return () => {
      cancelled = true;
    };
  }, [loading, planKey, revision]);

  async function loadSample() {
    setLoadingSample(true);
    await loadSamplePlan();
    setLoadingSample(false);
  }

  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const latestActivity = history ? [...history.activities].reverse().slice(0, 6) : [];
  const nextAssignment = plan && plan.length > 0 ? plan[0] : null;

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

      <Hero
        counts={counts}
        loading={loading}
        now={now}
        nextTitle={nextAssignment?.title ?? null}
        onAddAssignment={openNewTask}
        onLoadSample={() => void loadSample()}
        loadingSample={loadingSample}
      />

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Assignments" value={String(counts.total)} hint="In your plan" icon={BookOpen} tone="brand" share={100} loading={loading} />
        <StatCard
          label="Hours left"
          value={formatHours(counts.hoursLeft)}
          hint={`of ${formatHours(counts.hoursTotal)} in total`}
          icon={Timer}
          tone="neutral"
          share={counts.hoursTotal ? (counts.hoursLeft / counts.hoursTotal) * 100 : 0}
          loading={loading}
        />
        <StatCard
          label="In progress"
          value={String(counts.inProgress)}
          hint="Started, not handed in"
          icon={Clock3}
          tone="accent"
          share={counts.total ? (counts.inProgress / counts.total) * 100 : 0}
          loading={loading}
        />
        <StatCard
          label="Submitted"
          value={String(counts.done)}
          hint="Handed in"
          icon={CheckCircle2}
          tone="success"
          share={counts.total ? (counts.done / counts.total) * 100 : 0}
          loading={loading}
        />
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <UpNext
          items={plan ? plan.slice(0, 4) : null}
          error={planError}
          loading={loading}
          now={now}
          hasAssignments={counts.total > 0}
          taskById={taskById}
          onAddAssignment={openNewTask}
          onLoadSample={() => void loadSample()}
          loadingSample={loadingSample}
        />
        <ActivityCard history={history} items={latestActivity} error={historyError} now={now} />
      </div>

      <HowItWorks assignmentCount={counts.total} openCount={counts.open} prerequisiteCount={prerequisiteCount} onAddAssignment={openNewTask} />
    </>
  );
}

// ---------------------------------------------------------------------
// Hero: date, next assignment, quick summary and a big progress ring
// ---------------------------------------------------------------------

function Hero({
  counts,
  loading,
  now,
  nextTitle,
  onAddAssignment,
  onLoadSample,
  loadingSample,
}: {
  counts: Counts;
  loading: boolean;
  now: number;
  nextTitle: string | null;
  onAddAssignment: () => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}) {
  const percent = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
  const today = now
    ? new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
    : "Today";

  let headline = "Let's build your plan";
  if (loading) headline = "Loading your plan…";
  else if (counts.total > 0 && counts.open === 0) headline = "Every assignment is done. Great work!";
  else if (nextTitle) headline = `Next up: ${nextTitle}`;

  return (
    <section className="fade-up relative overflow-hidden rounded-3xl border border-line bg-panel/85 p-6 shadow-sm backdrop-blur-sm sm:p-8">
      {/* Soft gradient shapes in the theme colours */}
      <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-linear-to-br from-accent to-accent-2 opacity-25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-56 w-56 rounded-full bg-accent-2 opacity-10 blur-3xl" />

      <div className="relative grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-fg">{today}</p>
          <h1 className="wrap-anywhere mt-2 text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{headline}</h1>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted">
            {counts.total === 0 && !loading
              ? "Add your assignments, link the ones that depend on each other, and FlowMind plans the best order using graph algorithms."
              : `${counts.open} assignment${counts.open === 1 ? "" : "s"} left · ${formatHours(counts.hoursLeft)} of work to go.`}
          </p>

          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <HeroChip label="in progress" value={counts.inProgress} className="bg-accent/12 text-accent-fg" />
            <HeroChip label="due this week" value={counts.dueThisWeek} className={counts.dueThisWeek ? "bg-warning/12 text-warning-fg" : "bg-fg/[0.06] text-muted"} />
            <HeroChip label="overdue" value={counts.overdue} className={counts.overdue ? "bg-danger/12 text-danger-fg" : "bg-fg/[0.06] text-muted"} />
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {counts.total === 0 && !loading ? (
              <>
                <button type="button" onClick={onLoadSample} disabled={loadingSample} className={button.primary}>
                  {loadingSample ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  {loadingSample ? "Loading…" : "Load sample assignments"}
                </button>
                <button type="button" onClick={onAddAssignment} className={button.secondary}>
                  <Plus size={16} />
                  Add my own assignment
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={onAddAssignment} className={button.primary}>
                  <Plus size={17} />
                  New assignment
                </button>
                <Link href="/plan" className={button.secondary}>
                  <Route size={16} />
                  Open plan
                </Link>
              </>
            )}
          </div>
        </div>

        <ProgressRing percent={percent} done={counts.done} total={counts.total} />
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

/** Circle that fills up (in the theme gradient) as assignments are completed. */
function ProgressRing({ percent, done, total }: { percent: number; done: number; total: number }) {
  return (
    <div className="mx-auto flex flex-col items-center md:mx-0">
      <div
        className="relative h-40 w-40 rounded-full p-[12px]"
        style={{
          background: `conic-gradient(var(--accent), var(--accent-2) ${percent}%, color-mix(in oklab, var(--fg) 8%, transparent) ${percent}%)`,
        }}
        role="img"
        aria-label={`${percent}% of assignments done`}
      >
        <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-panel">
          <span className="text-3xl font-semibold tabular-nums tracking-tight text-fg">{percent}%</span>
          <span className="text-xs text-muted">done</span>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        <span className="font-semibold tabular-nums text-fg">{done}</span> of <span className="tabular-nums">{total}</span> assignments
        finished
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
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: keyof typeof statTones;
  share: number;
  loading: boolean;
}) {
  const style = statTones[tone];

  return (
    <Card className="p-5 transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-3xl font-semibold tabular-nums tracking-tight text-fg">{loading ? "–" : value}</p>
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
// Do next = the first assignments of the scheduler's plan (min-heap order)
// ---------------------------------------------------------------------

function UpNext({
  items,
  error,
  loading,
  now,
  hasAssignments,
  taskById,
  onAddAssignment,
  onLoadSample,
  loadingSample,
}: {
  items: ScheduleItem[] | null;
  error: string;
  loading: boolean;
  now: number;
  hasAssignments: boolean;
  taskById: Map<number, Task>;
  onAddAssignment: () => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}) {
  const { busyTaskId, updateStatus } = useTasks();

  return (
    <Card>
      <CardHeader
        icon={Flame}
        title="Do next"
        description="In the order the scheduler picked: prerequisites first, then the earliest deadline."
        aside={
          <>
            <DsaTag>Topological sort</DsaTag>
            <DsaTag>Min-heap</DsaTag>
          </>
        }
      />

      {error ? (
        <div className="p-5">
          <Alert tone="error" action={<Link href="/plan" className={button.secondary}>Fix it</Link>}>
            {error}
          </Alert>
        </div>
      ) : loading || items === null ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted">
          <Loader2 size={17} className="animate-spin" />
          Planning…
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={hasAssignments ? "Nothing left to do" : "No assignments yet"}
          description={
            hasAssignments
              ? "Every assignment is done. Add new assignments when your next course starts."
              : "Load the sample DSA plan to see FlowMind in action, or add your own assignments."
          }
          action={
            hasAssignments ? (
              <button type="button" onClick={onAddAssignment} className={button.primary}>
                <Plus size={16} />
                New assignment
              </button>
            ) : (
              <button type="button" onClick={onLoadSample} disabled={loadingSample} className={button.primary}>
                {loadingSample ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                Load sample assignments
              </button>
            )
          }
        />
      ) : (
        <ol className="divide-y divide-line">
          {items.map((item) => {
            const task = taskById.get(item.id);
            if (!task) return null;
            const overdue = isOverdue(task, now);
            const inProgress = task.status === "In Progress";

            return (
              <li key={item.id} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-fg/[0.02]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-accent to-accent-2 text-sm font-semibold tabular-nums text-on-accent shadow-md shadow-accent/25">
                  {item.order}
                </span>
                <CourseBadge course={item.course} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-fg" title={item.title}>
                    {item.title}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                    <span>{formatHours(item.hours)}</span>
                    <span className={overdue ? "font-medium text-danger-fg" : ""}>
                      {task.due === "Not set" ? "no deadline" : `due ${formatDue(task.due)}`}
                    </span>
                    {item.on_critical_path && <span className="font-medium text-warning-fg">critical</span>}
                    {inProgress && <span className="font-medium text-accent-fg">in progress</span>}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyTaskId === task.id}
                  onClick={() => void updateStatus(task, inProgress ? "Completed" : "In Progress")}
                  className={`${inProgress ? button.primary : button.secondary} h-9 px-3`}
                >
                  {busyTaskId === task.id ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : inProgress ? (
                    <Check size={15} />
                  ) : (
                    <Play size={14} />
                  )}
                  <span className="hidden sm:inline">{inProgress ? "Submit" : "Start"}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {items && items.length > 0 && (
        <div className="border-t border-line px-5 py-3">
          <Link href="/plan" className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-fg hover:underline">
            See the whole plan
            <ArrowRight size={13} />
          </Link>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------
// "How FlowMind works": the three steps of the app, with live progress.
// ---------------------------------------------------------------------

function HowItWorks({
  assignmentCount,
  openCount,
  prerequisiteCount,
  onAddAssignment,
}: {
  assignmentCount: number;
  openCount: number;
  prerequisiteCount: number;
  onAddAssignment: () => void;
}) {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const steps = [
    {
      title: "Add your assignments",
      text: "Each assignment gets a course, work hours, a deadline and a priority.",
      status: assignmentCount ? `${plural(assignmentCount, "assignment")} added` : "No assignments yet",
      done: assignmentCount > 0,
      dsa: [] as string[],
      action: (
        <button type="button" onClick={onAddAssignment} className={`${button.secondary} h-9 px-3`}>
          <Plus size={15} />
          Add assignment
        </button>
      ),
    },
    {
      title: "Link prerequisites",
      text: "Draw arrows for “finish this before that”, e.g. Design doc → Final report.",
      status: prerequisiteCount ? plural(prerequisiteCount, "prerequisite") : "No prerequisites yet",
      done: prerequisiteCount > 0,
      dsa: ["Directed graph"],
      action: (
        <Link href="/plan" className={`${button.secondary} h-9 px-3`}>
          Open plan
          <ArrowRight size={15} />
        </Link>
      ),
    },
    {
      title: "Get your plan",
      text: "Prerequisites first, then the earliest deadline. The longest chain is your critical path.",
      status: openCount ? `${plural(openCount, "assignment")} to plan` : "Needs assignments",
      done: false,
      dsa: ["Topological sort", "Min-heap", "Critical path"],
      action: (
        <Link href="/plan#generate" className={`${button.primary} h-9 px-3`}>
          <Sparkles size={15} />
          Plan
        </Link>
      ),
    },
  ];

  return (
    <Card className="mt-6">
      <CardHeader icon={Route} title="How FlowMind works" description="Three steps from a list of assignments to a smart plan." />
      {/* Three columns only when there is room (lg); stacked on tablets and phones. */}
      <ol className="grid gap-px overflow-hidden rounded-b-2xl bg-line lg:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex min-w-0 flex-col bg-panel p-5">
            <span className={`absolute inset-x-0 top-0 h-0.5 ${step.done ? "bg-linear-to-r from-accent to-accent-2" : "bg-transparent"}`} />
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
      <CardHeader icon={History} title="Recent activity" description="Every change becomes a node in a linked list." aside={<DsaTag>Linked list</DsaTag>} />

      {error ? (
        <p className="px-5 py-8 text-center text-sm text-muted">{error}</p>
      ) : !history ? (
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted">
          <Loader2 size={17} className="animate-spin" />
          Loading activity…
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={History} title="No activity yet" description="Add, start or finish an assignment and it will show up here." />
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
          {history.total_activities} node{history.total_activities === 1 ? "" : "s"} in the list · append is O(1) thanks to the
          tail pointer · kept in memory, so it starts empty when the backend restarts.
        </p>
      )}
    </Card>
  );
}

/** Backend wording ("Status changed to In Progress") -> friendly wording ("Started"). */
function activityLabel(action: string): string {
  if (action === "Created") return "Added";
  if (action.endsWith("In Progress")) return "Started";
  if (action.endsWith("Completed")) return "Submitted";
  if (action.endsWith("Pending")) return "Moved back to not started";
  return action;
}

function ActivityRow({ item, now }: { item: ActivityItem; now: number }) {
  let Icon: LucideIcon = Play;
  let tone = "bg-accent/15 text-accent-fg";
  if (item.action === "Created") {
    Icon = Plus;
    tone = "bg-info/15 text-info-fg";
  } else if (item.action === "Deleted") {
    Icon = Trash2;
    tone = "bg-danger/15 text-danger-fg";
  } else if (item.action.endsWith("Completed")) {
    Icon = Check;
    tone = "bg-success/15 text-success-fg";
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
          {activityLabel(item.action)} · #{item.task_id}
          {when && ` · ${when}`}
        </p>
      </div>
    </li>
  );
}
