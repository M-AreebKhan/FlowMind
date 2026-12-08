"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  Eraser,
  GitBranch,
  ListOrdered,
  Timer,
  Loader2,
  Plus,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useTasks } from "@/components/TasksProvider";
import { WorkflowGraph } from "@/components/workflow/WorkflowGraph";
import {
  Alert,
  Card,
  CardHeader,
  DsaTag,
  EmptyState,
  PageHeader,
  PriorityBadge,
  CourseBadge,
  button,
  formatHours,
  inputClass,
} from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { saveDependencies, useDependencies } from "@/lib/dependency-store";
import { CustomStack } from "@/lib/stack";
import type { Dependency, ScheduleResult, Task } from "@/lib/types";

// =====================================================================
// PLAN: 1. link prerequisites  ->  2. generate the plan  ->  3. follow it
// (this page replaces the old "Graph Studio" and "Smart Scheduler" pages)
// =====================================================================

/** The three things the backend does when you press "Generate plan". */
const ALGORITHM_STEPS = [
  {
    title: "Build a directed graph",
    text: "Assignments become vertices and prerequisites become edges, stored as an adjacency list.",
  },
  {
    title: "Topological sort (Kahn's algorithm)",
    text: "An assignment becomes ready only when all of its prerequisites are done. Assignments that wait for each other in a loop are detected as a cycle.",
  },
  {
    title: "Min-heap: earliest deadline first",
    text: "When several assignments are ready at the same time, the one due soonest goes first (then the higher priority).",
  },
  {
    title: "Critical path (dynamic programming)",
    text: "The chain of prerequisites with the most work hours. Falling behind on it delays everything after it.",
  },
];

/** Result of the last "Generate plan" click, remembered with the input it was made from. */
type Outcome =
  | { kind: "plan"; result: ScheduleResult; inputKey: string }
  | { kind: "error"; message: string; blockedIds: number[]; inputKey: string };

export default function PlanPage() {
  const { tasks, loading, loadError, openNewTask, notify } = useTasks();
  const savedDependencies = useDependencies();

  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [running, setRunning] = useState(false);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [undoCount, setUndoCount] = useState(0);

  // DSA: Stack. Holds earlier versions of the prerequisites, for Undo.
  const undoStack = useRef(new CustomStack<Dependency[]>());

  // Graph VERTICES: assignments that still have to be done (submitted ones are left out).
  const activeTasks = useMemo(
    () => tasks.filter((task) => task.status !== "Completed").sort((a, b) => a.id - b.id),
    [tasks]
  );
  const activeIds = useMemo(() => new Set(activeTasks.map((task) => task.id)), [activeTasks]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const titleOf = (id: number) => taskById.get(id)?.title ?? `Assignment #${id}`;

  // Graph EDGES: saved prerequisites whose two assignments are both still open.
  const dependencies = useMemo(
    () => savedDependencies.filter((dep) => activeIds.has(dep.before) && activeIds.has(dep.after)),
    [savedDependencies, activeIds]
  );

  // A plan only belongs to the exact assignments + prerequisites it was made from.
  // When either changes, the old result is hidden automatically.
  const inputKey = useMemo(
    () => JSON.stringify([activeTasks.map((task) => [task.id, task.priority, task.hours, task.due]), dependencies]),
    [activeTasks, dependencies]
  );
  const current = outcome !== null && outcome.inputKey === inputKey ? outcome : null;
  const plan = current?.kind === "plan" ? current.result : null;
  const failure = current?.kind === "error" ? current : null;
  const isOutdated = outcome !== null && current === null;

  const orderById = useMemo(
    () => new Map<number, number>(plan ? plan.schedule.map((item) => [item.id, item.order]) : []),
    [plan]
  );
  const blockedIds = useMemo(() => new Set<number>(failure ? failure.blockedIds : []), [failure]);
  // Critical path: the assignments on it, and its arrows as "before->after" keys.
  const criticalIds = useMemo(() => new Set<number>(plan ? plan.critical_path : []), [plan]);
  const criticalEdges = useMemo(() => {
    const path = plan ? plan.critical_path : [];
    return new Set(path.slice(1).map((id, index) => `${path[index]}->${id}`));
  }, [plan]);

  // Re-create the graph (fresh layout) when tasks appear/disappear or on "Auto-arrange".
  const graphKey = `${layoutVersion}:${activeTasks.map((task) => task.id).join(",")}`;

  // ---------------------------------------------------------------
  // Changing prerequisites. Every change goes through here:
  //   1. PUSH the current prerequisites onto the undo stack
  //   2. save the new prerequisites
  // ---------------------------------------------------------------
  function changeConnections(next: Dependency[], message?: string) {
    undoStack.current.push(savedDependencies);
    setUndoCount(undoStack.current.size());
    saveDependencies(next);
    if (message) notify(message);
  }

  /** Add the arrow before -> after. Returns false if it is not allowed. */
  function connect(before: number, after: number): boolean {
    if (before === after) {
      notify("An assignment cannot be its own prerequisite.", "error");
      return false;
    }
    if (!activeIds.has(before) || !activeIds.has(after)) {
      notify("Both assignments must still be open (not done).", "error");
      return false;
    }
    if (savedDependencies.some((dep) => dep.before === before && dep.after === after)) {
      notify("This prerequisite already exists.", "error");
      return false;
    }
    changeConnections([...savedDependencies, { before, after }]);
    return true;
  }

  function removeConnection(target: Dependency) {
    changeConnections(
      savedDependencies.filter((dep) => !(dep.before === target.before && dep.after === target.after)),
      "Prerequisite removed. Press Undo to bring it back."
    );
  }

  function clearConnections() {
    if (dependencies.length === 0) return;
    changeConnections([], "All prerequisites cleared. Press Undo to bring them back.");
  }

  // Undo = POP the most recent state from the stack (Last In, First Out).
  function undo() {
    const previous = undoStack.current.pop();
    setUndoCount(undoStack.current.size());
    if (previous === null) return;
    saveDependencies(previous);
    notify("Undone: the previous prerequisites are back.");
  }

  // ---------------------------------------------------------------
  // Generate the plan: the backend runs graph + Kahn + min-heap.
  // ---------------------------------------------------------------
  async function generatePlan() {
    const key = inputKey;
    setRunning(true);
    try {
      const result = await api.smartSchedule(dependencies);
      setOutcome({ kind: "plan", result, inputKey: key });
    } catch (error) {
      setOutcome({
        kind: "error",
        message: errorMessage(error, "Could not generate the plan."),
        blockedIds: error instanceof ApiError ? error.blockedTaskIds : [],
        inputKey: key,
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Plan"
        title="Plan"
        description="Link assignments to their prerequisites, then let FlowMind work out the best order to do them in."
      />

      {loadError && (
        <Alert tone="error" title="The backend is not reachable" className="mb-6">
          {loadError}
        </Alert>
      )}

      {/* ---------------- STEP 1: link prerequisites ---------------- */}
      <Card>
        <CardHeader
          step={1}
          title="Link prerequisites"
          description={
            <>
              Drag from the dot on the <b className="font-semibold text-fg">right</b> of an assignment to the dot on
              the <b className="font-semibold text-fg">left</b> of another. An arrow A → B means “finish A
              before B”.
            </>
          }
          aside={<DsaTag>Directed graph</DsaTag>}
        />

        <div>
          <div className="h-[440px] border-b border-line lg:h-[500px]">
            {loading ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-muted">
                <Loader2 size={17} className="animate-spin" />
                Loading assignments…
              </div>
            ) : activeTasks.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  icon={GitBranch}
                  title="No open assignments yet"
                  description="Add a few assignments first (or load the sample assignments on the Today page). Submitted assignments are left out of the plan."
                  action={
                    <button type="button" onClick={openNewTask} className={button.primary}>
                      <Plus size={16} />
                      New assignment
                    </button>
                  }
                />
              </div>
            ) : (
              <WorkflowGraph
                key={graphKey}
                tasks={activeTasks}
                dependencies={dependencies}
                orderById={orderById}
                blockedIds={blockedIds}
                criticalIds={criticalIds}
                criticalEdges={criticalEdges}
                onConnect={connect}
                onAutoArrange={() => setLayoutVersion((version) => version + 1)}
              />
            )}
          </div>

          <ConnectionsPanel
            tasks={activeTasks}
            dependencies={dependencies}
            undoCount={undoCount}
            titleOf={titleOf}
            onAdd={connect}
            onRemove={removeConnection}
            onClear={clearConnections}
            onUndo={undo}
          />
        </div>
      </Card>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        {/* ---------------- STEP 2: generate the plan ---------------- */}
        <Card>
          <div id="generate" className="scroll-mt-24" />
          <CardHeader
            step={2}
            title="Generate the plan"
            description="The backend runs three steps on your graph:"
            aside={
              <>
                <DsaTag>Topological sort</DsaTag>
                <DsaTag>Min-heap</DsaTag>
              </>
            }
          />
          <div className="p-5">
            <ol className="space-y-4">
              {ALGORITHM_STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/12 text-[11px] font-semibold text-accent-fg ring-1 ring-accent/25">
                    {"abcd"[index]}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-fg">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>

            <button
              type="button"
              onClick={() => void generatePlan()}
              disabled={running || loading || activeTasks.length === 0}
              className={`${button.primary} mt-6 h-11 w-full`}
            >
              {running ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
              {running ? "Running the algorithm…" : "Generate plan"}
            </button>

            {failure && (
              <Alert
                tone="error"
                className="mt-4"
                title={failure.blockedIds.length > 0 ? "Circular dependency found" : "Could not generate the plan"}
              >
                {failure.blockedIds.length > 0 ? (
                  <>
                    These assignments are in a loop (or wait for one), so they can never be done:{" "}
                    <b className="font-semibold">{failure.blockedIds.map(titleOf).join(", ")}</b>. They are marked red
                    on the graph. Remove one arrow of the loop, or press Undo.
                  </>
                ) : (
                  failure.message
                )}
              </Alert>
            )}
          </div>
        </Card>

        {/* ---------------- STEP 3: follow the order ---------------- */}
        <Card>
          <CardHeader step={3} title="Your plan" description="Work from top to bottom. Hours add up as you go." />
          {plan ? (
            <PlanResult plan={plan} titleOf={titleOf} />
          ) : (
            <EmptyState
              icon={ListOrdered}
              title={isOutdated ? "Something changed" : "No plan yet"}
              description={
                isOutdated
                  ? "Your assignments or prerequisites changed since the last plan. Press “Generate plan” again."
                  : "Press “Generate plan” and the recommended order appears here, also as step numbers on the graph."
              }
            />
          )}
        </Card>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Under the graph: the list of prerequisites with Undo/Clear (left) and a
// form to add one without dragging (right).
// ---------------------------------------------------------------------

const selectClass = inputClass;

function ConnectionsPanel({
  tasks,
  dependencies,
  undoCount,
  titleOf,
  onAdd,
  onRemove,
  onClear,
  onUndo,
}: {
  tasks: Task[];
  dependencies: Dependency[];
  undoCount: number;
  titleOf: (id: number) => string;
  onAdd: (before: number, after: number) => boolean;
  onRemove: (dep: Dependency) => void;
  onClear: () => void;
  onUndo: () => void;
}) {
  const [first, setFirst] = useState("");
  const [then, setThen] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!first || !then) return;
    if (onAdd(Number(first), Number(then))) {
      setFirst("");
      setThen("");
    }
  }

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 border-b border-line lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="text-sm font-semibold text-fg">
            Prerequisites <span className="ml-1 font-normal tabular-nums text-subtle">{dependencies.length}</span>
          </p>
          <div className="flex items-center">
            <button
              type="button"
              onClick={onUndo}
              disabled={undoCount === 0}
              title="Undo the last change"
              className={`${button.ghost} h-8 px-2.5`}
            >
              <Undo2 size={15} />
              Undo{undoCount > 0 && <span className="tabular-nums text-subtle">({undoCount})</span>}
            </button>
            <button
              type="button"
              onClick={onClear}
              disabled={dependencies.length === 0}
              title="Remove all prerequisites"
              className={`${button.ghost} h-8 px-2.5`}
            >
              <Eraser size={15} />
              Clear
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 pt-3">
          <DsaTag>Stack (LIFO)</DsaTag>
          <span className="text-[11px] text-subtle">Undo restores the last change first.</span>
        </div>

        <div className="max-h-64 overflow-y-auto p-3">
          {dependencies.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs leading-5 text-subtle">
              No prerequisites yet. Drag between two assignments on the graph, or use the form. Assignments without
              prerequisites can still be planned.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-1.5 xl:grid-cols-2">
              {dependencies.map((dep) => (
                <li
                  key={`${dep.before}->${dep.after}`}
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-raised/60 py-1.5 pl-3 pr-1.5 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate text-fg" title={titleOf(dep.before)}>
                    {titleOf(dep.before)}
                  </span>
                  <ArrowRight size={13} className="shrink-0 text-accent-fg" />
                  <span className="min-w-0 flex-1 truncate text-fg" title={titleOf(dep.after)}>
                    {titleOf(dep.after)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(dep)}
                    aria-label={`Remove prerequisite ${titleOf(dep.before)} before ${titleOf(dep.after)}`}
                    className={button.iconDanger}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-2 p-4">
        <p className="text-xs font-medium text-fg-soft">Add a prerequisite without dragging</p>
        <select value={first} onChange={(event) => setFirst(event.target.value)} aria-label="Assignment to finish first" className={selectClass}>
          <option value="">First finish…</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              #{task.id} {task.title}
            </option>
          ))}
        </select>
        <div className="flex justify-center text-subtle">
          <ArrowDown size={14} />
        </div>
        <select value={then} onChange={(event) => setThen(event.target.value)} aria-label="Assignment to do after it" className={selectClass}>
          <option value="">…then do</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id} disabled={String(task.id) === first}>
              #{task.id} {task.title}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!first || !then || first === then} className={`${button.secondary} w-full`}>
          <Plus size={15} />
          Add prerequisite
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------
// Step 3: the execution order returned by the backend
// ---------------------------------------------------------------------

function PlanResult({ plan, titleOf }: { plan: ScheduleResult; titleOf: (id: number) => string }) {
  return (
    <div className="p-5">
      <ol className="space-y-2">
        {plan.schedule.map((item) => (
          <li
            key={item.id}
            className={`flex items-center gap-3 rounded-xl border bg-raised/60 px-3 py-2.5 transition hover:border-line-strong ${
              item.on_critical_path ? "border-warning/40" : "border-line"
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-accent to-accent-2 text-sm font-semibold tabular-nums text-on-accent shadow-md shadow-accent/25">
              {item.order}
            </span>
            <CourseBadge course={item.course} />
            <div className="min-w-0 flex-1">
              <p className="wrap-anywhere text-sm font-medium leading-snug text-fg">{item.title}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-subtle">
                <span>{formatHours(item.hours)}</span>
                <span>
                  hour {item.start_hour}–{item.finish_hour}
                </span>
                {item.on_critical_path && <span className="font-medium text-warning-fg">critical</span>}
              </p>
            </div>
            <PriorityBadge priority={item.priority} />
          </li>
        ))}
      </ol>

      {/* The critical path, written out as a chain */}
      {plan.critical_path.length > 1 && (
        <div className="mt-5 rounded-xl border border-warning/30 bg-warning/[0.07] p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-warning-fg">
            <Timer size={15} />
            Critical path · {formatHours(plan.critical_hours)}
          </p>
          <p className="wrap-anywhere mt-1.5 text-xs leading-5 text-fg-soft">
            {plan.critical_path.map(titleOf).join("  →  ")}
          </p>
          <p className="mt-1.5 text-[11px] leading-5 text-subtle">
            The longest chain of prerequisites. These assignments can&apos;t be skipped or reordered, so start them early.
          </p>
        </div>
      )}

      {/* 2 x 2: the plan card is narrow, four columns would squeeze the labels together */}
      <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-line bg-raised/40 p-4 text-xs">
        <div className="col-span-2">
          <dt className="text-subtle">Algorithm</dt>
          <dd className="mt-1 font-medium text-fg">{plan.algorithm}</dd>
        </div>
        <div>
          <dt className="text-subtle">Assignments (vertices)</dt>
          <dd className="mt-1 font-medium tabular-nums text-fg">{plan.total_tasks}</dd>
        </div>
        <div>
          <dt className="text-subtle">Prerequisites (edges)</dt>
          <dd className="mt-1 font-medium tabular-nums text-fg">{plan.total_dependencies}</dd>
        </div>
        <div>
          <dt className="text-subtle">Total work</dt>
          <dd className="mt-1 font-medium tabular-nums text-fg">{formatHours(plan.total_hours)}</dd>
        </div>
        <div>
          <dt className="text-subtle">Time complexity</dt>
          <dd className="mt-1 font-mono text-accent-fg">{plan.complexity}</dd>
        </div>
      </dl>
    </div>
  );
}
