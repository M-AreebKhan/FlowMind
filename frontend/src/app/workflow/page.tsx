"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  Eraser,
  GitBranch,
  ListOrdered,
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
  button,
} from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { saveDependencies, useDependencies } from "@/lib/dependency-store";
import { CustomStack } from "@/lib/stack";
import type { Dependency, ScheduleResult, Task } from "@/lib/types";

// =====================================================================
// WORKFLOW: 1. connect tasks  ->  2. generate the plan  ->  3. follow it
// (this page replaces the old "Graph Studio" and "Smart Scheduler" pages)
// =====================================================================

/** The three things the backend does when you press "Generate plan". */
const ALGORITHM_STEPS = [
  {
    title: "Build a directed graph",
    text: "Tasks become vertices and your arrows become edges, stored as an adjacency list.",
  },
  {
    title: "Topological sort (Kahn's algorithm)",
    text: "A task becomes ready only when all of its prerequisites are done. Tasks that wait for each other in a loop are detected as a cycle.",
  },
  {
    title: "Min-heap by priority",
    text: "When several tasks are ready at the same time, the highest priority one goes first.",
  },
];

/** Result of the last "Generate plan" click, remembered with the input it was made from. */
type Outcome =
  | { kind: "plan"; result: ScheduleResult; inputKey: string }
  | { kind: "error"; message: string; blockedIds: number[]; inputKey: string };

export default function WorkflowPage() {
  const { tasks, loading, loadError, openNewTask, notify } = useTasks();
  const savedDependencies = useDependencies();

  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [running, setRunning] = useState(false);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [undoCount, setUndoCount] = useState(0);

  // DSA: Stack. Holds earlier versions of the connections, for Undo.
  const undoStack = useRef(new CustomStack<Dependency[]>());

  // Graph VERTICES: tasks that still have to be done (completed ones are left out).
  const activeTasks = useMemo(
    () => tasks.filter((task) => task.status !== "Completed").sort((a, b) => a.id - b.id),
    [tasks]
  );
  const activeIds = useMemo(() => new Set(activeTasks.map((task) => task.id)), [activeTasks]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const titleOf = (id: number) => taskById.get(id)?.title ?? `Task #${id}`;

  // Graph EDGES: saved connections whose two tasks are both still open.
  const dependencies = useMemo(
    () => savedDependencies.filter((dep) => activeIds.has(dep.before) && activeIds.has(dep.after)),
    [savedDependencies, activeIds]
  );

  // A plan only belongs to the exact tasks + connections it was made from.
  // When either changes, the old result is hidden automatically.
  const inputKey = useMemo(
    () => JSON.stringify([activeTasks.map((task) => [task.id, task.priority]), dependencies]),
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

  // Re-create the graph (fresh layout) when tasks appear/disappear or on "Auto-arrange".
  const graphKey = `${layoutVersion}:${activeTasks.map((task) => task.id).join(",")}`;

  // ---------------------------------------------------------------
  // Changing connections. Every change goes through here:
  //   1. PUSH the current connections onto the undo stack
  //   2. save the new connections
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
      notify("A task cannot depend on itself.", "error");
      return false;
    }
    if (!activeIds.has(before) || !activeIds.has(after)) {
      notify("Both tasks must still be open (not completed).", "error");
      return false;
    }
    if (savedDependencies.some((dep) => dep.before === before && dep.after === after)) {
      notify("These two tasks are already connected.", "error");
      return false;
    }
    changeConnections([...savedDependencies, { before, after }]);
    return true;
  }

  function removeConnection(target: Dependency) {
    changeConnections(
      savedDependencies.filter((dep) => !(dep.before === target.before && dep.after === target.after)),
      "Connection removed. Press Undo to bring it back."
    );
  }

  function clearConnections() {
    if (dependencies.length === 0) return;
    changeConnections([], "All connections cleared. Press Undo to bring them back.");
  }

  // Undo = POP the most recent state from the stack (Last In, First Out).
  function undo() {
    const previous = undoStack.current.pop();
    setUndoCount(undoStack.current.size());
    if (previous === null) return;
    saveDependencies(previous);
    notify("Undone: the previous connections are back.");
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
        title="Workflow"
        description="Connect tasks in the order they must happen, then let FlowMind work out the best order to do them in."
      />

      {loadError && (
        <Alert tone="error" title="The backend is not reachable" className="mb-6">
          {loadError}
        </Alert>
      )}

      {/* ---------------- STEP 1: connect tasks ---------------- */}
      <Card>
        <CardHeader
          step={1}
          title="Connect your tasks"
          description={
            <>
              Drag from the dot on the <b className="font-semibold text-slate-200">right</b> of a task to the dot on
              the <b className="font-semibold text-slate-200">left</b> of another. An arrow A → B means “finish A
              before starting B”.
            </>
          }
          aside={<DsaTag>Directed graph</DsaTag>}
        />

        <div>
          <div className="h-[440px] border-b border-line lg:h-[500px]">
            {loading ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-400">
                <Loader2 size={17} className="animate-spin" />
                Loading tasks…
              </div>
            ) : activeTasks.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  icon={GitBranch}
                  title="No open tasks to connect"
                  description="Add a few tasks first. Completed tasks are left out of the plan."
                  action={
                    <button type="button" onClick={openNewTask} className={button.primary}>
                      <Plus size={16} />
                      New task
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
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-[11px] font-semibold text-slate-300">
                    {"abc"[index]}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-100">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-slate-400">{step.text}</p>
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
                    These tasks are in a loop (or wait for one), so they can never start:{" "}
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
          <CardHeader step={3} title="Follow the order" description="Work through the tasks from top to bottom." />
          {plan ? (
            <PlanResult plan={plan} />
          ) : (
            <EmptyState
              icon={ListOrdered}
              title={isOutdated ? "Something changed" : "No plan yet"}
              description={
                isOutdated
                  ? "Your tasks or connections changed since the last plan. Press “Generate plan” again."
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
// Under the graph: the list of connections with Undo/Clear (left) and a
// form to add a connection without dragging (right).
// ---------------------------------------------------------------------

const selectClass =
  "h-10 w-full rounded-xl border border-line bg-raised px-3 text-sm text-slate-100 outline-none focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20";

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
          <p className="text-sm font-semibold text-white">
            Connections <span className="ml-1 font-normal tabular-nums text-slate-500">{dependencies.length}</span>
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
              Undo{undoCount > 0 && <span className="tabular-nums text-slate-500">({undoCount})</span>}
            </button>
            <button
              type="button"
              onClick={onClear}
              disabled={dependencies.length === 0}
              title="Remove all connections"
              className={`${button.ghost} h-8 px-2.5`}
            >
              <Eraser size={15} />
              Clear
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 pt-3">
          <DsaTag>Stack (LIFO)</DsaTag>
          <span className="text-[11px] text-slate-500">Undo restores the last change first.</span>
        </div>

        <div className="max-h-64 overflow-y-auto p-3">
          {dependencies.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs leading-5 text-slate-500">
              No connections yet. Drag between two tasks on the graph, or use the form. Tasks without
              connections can still be planned.
            </p>
          ) : (
            <ul className="grid gap-1.5 xl:grid-cols-2">
              {dependencies.map((dep) => (
                <li
                  key={`${dep.before}->${dep.after}`}
                  className="flex items-center gap-2 rounded-lg border border-line bg-raised/60 py-1.5 pl-3 pr-1.5 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate text-slate-200" title={titleOf(dep.before)}>
                    {titleOf(dep.before)}
                  </span>
                  <ArrowRight size={13} className="shrink-0 text-violet-400" />
                  <span className="min-w-0 flex-1 truncate text-slate-200" title={titleOf(dep.after)}>
                    {titleOf(dep.after)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(dep)}
                    aria-label={`Remove connection ${titleOf(dep.before)} to ${titleOf(dep.after)}`}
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
        <p className="text-xs font-medium text-slate-300">Add a connection without dragging</p>
        <select value={first} onChange={(event) => setFirst(event.target.value)} aria-label="Task to finish first" className={selectClass}>
          <option value="">First finish…</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              #{task.id} {task.title}
            </option>
          ))}
        </select>
        <div className="flex justify-center text-slate-500">
          <ArrowDown size={14} />
        </div>
        <select value={then} onChange={(event) => setThen(event.target.value)} aria-label="Task to start after it" className={selectClass}>
          <option value="">…then start</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id} disabled={String(task.id) === first}>
              #{task.id} {task.title}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!first || !then || first === then} className={`${button.secondary} w-full`}>
          <Plus size={15} />
          Add connection
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------
// Step 3: the execution order returned by the backend
// ---------------------------------------------------------------------

function PlanResult({ plan }: { plan: ScheduleResult }) {
  return (
    <div className="p-5">
      <ol className="space-y-2">
        {plan.schedule.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-xl border border-line bg-raised/60 px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-sm font-semibold tabular-nums text-emerald-300">
              {item.order}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium leading-snug text-slate-100">{item.title}</p>
              <p className="text-xs text-slate-500">
                #{item.id} · {item.department}
              </p>
            </div>
            <PriorityBadge priority={item.priority} />
          </li>
        ))}
      </ol>

      <dl className="mt-5 grid grid-cols-3 gap-3 rounded-xl border border-line bg-raised/40 p-4 text-xs">
        <div className="col-span-3">
          <dt className="text-slate-500">Algorithm</dt>
          <dd className="mt-1 font-medium text-slate-200">{plan.algorithm}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Vertices (tasks)</dt>
          <dd className="mt-1 font-medium tabular-nums text-slate-200">{plan.total_tasks}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Edges (arrows)</dt>
          <dd className="mt-1 font-medium tabular-nums text-slate-200">{plan.total_dependencies}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Time complexity</dt>
          <dd className="mt-1 font-mono text-violet-300">{plan.complexity}</dd>
        </div>
      </dl>
    </div>
  );
}
