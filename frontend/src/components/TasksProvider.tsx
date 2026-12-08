"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { getDependencies, saveDependencies } from "@/lib/dependency-store";
import { SAMPLE_PLAN, dateInDays } from "@/lib/sample-plan";
import { STATUS_LABEL, type NewTaskInput, type Status, type Task } from "@/lib/types";
import { NewTaskModal } from "./NewTaskModal";

/**
 * ONE shared place for task data.
 *
 * <TasksProvider> wraps every page (see app/layout.tsx). It loads the tasks
 * from the backend once, keeps them in React state and offers actions
 * (create, change status, delete). Pages call useTasks() instead of fetching
 * on their own, so Dashboard, Tasks and Workflow always show the same data.
 *
 * It also owns the "New task" dialog and the small pop-up notifications.
 */

type Toast = { id: number; text: string; tone: "success" | "error" };

type TasksContextValue = {
  tasks: Task[];
  loading: boolean; // true until the first load has finished
  loadError: string; // "" when the backend answered
  busyTaskId: number | null; // task that is being updated right now
  revision: number; // goes up after every change (the Dashboard uses it to refresh activity)
  refresh: () => Promise<void>;
  createTask: (input: NewTaskInput) => Promise<Task>;
  updateStatus: (task: Task, status: Status) => Promise<void>;
  deleteTask: (task: Task) => Promise<void>;
  openNewTask: () => void;
  loadSamplePlan: () => Promise<void>; // demo: adds sample assignments with prerequisites
  notify: (text: string, tone?: Toast["tone"]) => void;
};

const TasksContext = createContext<TasksContextValue | null>(null);

type LoadResult = { ok: true; tasks: Task[] } | { ok: false; error: string };

/** GET /tasks, turned into a result object (this function never touches React state). */
async function fetchTasks(): Promise<LoadResult> {
  try {
    return { ok: true, tasks: await api.getTasks() };
  } catch (error) {
    return { ok: false, error: errorMessage(error, "Unable to load assignments.") };
  }
}

/** Forget saved graph connections that point to tasks which no longer exist. */
function forgetMissingTasks(tasks: Task[]) {
  const ids = new Set(tasks.map((task) => task.id));
  const saved = getDependencies();
  const kept = saved.filter((dep) => ids.has(dep.before) && ids.has(dep.after));
  if (kept.length !== saved.length) saveDependencies(kept);
}

/** Read the shared task data inside any page or component. */
export function useTasks(): TasksContextValue {
  const value = useContext(TasksContext);
  if (!value) {
    throw new Error("useTasks() must be used inside <TasksProvider>.");
  }
  return value;
}

export function TasksProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [isModalOpen, setModalOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const notify = useCallback((text: string, tone: Toast["tone"] = "success") => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, text, tone }));
  }, []);

  // ---- Load all tasks (GET /tasks) ----
  // Put the result of fetchTasks() into state.
  const applyLoadResult = useCallback((result: LoadResult) => {
    if (result.ok) {
      setTasks(result.tasks);
      setLoadError("");
      forgetMissingTasks(result.tasks);
    } else {
      setLoadError(result.error);
    }
    setLoading(false);
  }, []);

  // Load once when the app starts.
  useEffect(() => {
    let cancelled = false;
    fetchTasks().then((result) => {
      if (!cancelled) applyLoadResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [applyLoadResult]);

  // Load again (the "Refresh" and "Retry" buttons).
  // `revision` goes up too, so the Dashboard reloads its activity feed.
  const refresh = useCallback(async () => {
    applyLoadResult(await fetchTasks());
    setRevision((value) => value + 1);
  }, [applyLoadResult]);

  // Hide the notification after a few seconds.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // ---- Create (POST /tasks) ----
  const createTask = useCallback(
    async (input: NewTaskInput) => {
      const created = await api.createTask(input); // errors are shown inside the dialog
      setTasks((current) => [created, ...current]);
      setRevision((value) => value + 1);
      notify(`Assignment "${created.title}" added`);
      return created;
    },
    [notify]
  );

  // ---- Change status (PATCH /tasks/{id}/status) ----
  const updateStatus = useCallback(
    async (task: Task, status: Status) => {
      if (task.status === status) return;

      setBusyTaskId(task.id);
      try {
        const updated = await api.updateStatus(task.id, status);
        setTasks((current) =>
          current.map((item) => (item.id === updated.id ? updated : item))
        );
        setRevision((value) => value + 1);
        notify(`"${updated.title}" is now ${STATUS_LABEL[status]}`);
      } catch (error) {
        notify(errorMessage(error, "Unable to update the assignment."), "error");
      } finally {
        setBusyTaskId(null);
      }
    },
    [notify]
  );

  // ---- Delete (DELETE /tasks/{id}) ----
  const deleteTask = useCallback(
    async (task: Task) => {
      if (!window.confirm(`Delete "${task.title}" permanently?`)) return;

      setBusyTaskId(task.id);
      try {
        await api.deleteTask(task.id);
        setTasks((current) => current.filter((item) => item.id !== task.id));

        // Also remove this task's connections from the workflow graph.
        saveDependencies(
          getDependencies().filter(
            (dep) => dep.before !== task.id && dep.after !== task.id
          )
        );

        setRevision((value) => value + 1);
        notify(`Assignment "${task.title}" deleted`);
      } catch (error) {
        notify(errorMessage(error, "Unable to delete the assignment."), "error");
      } finally {
        setBusyTaskId(null);
      }
    },
    [notify]
  );

  const openNewTask = useCallback(() => setModalOpen(true), []);

  // ---- Demo: load ready-made assignments (lib/sample-plan.ts) ----
  // Creates the assignments one by one, then saves their prerequisite arrows.
  const loadSamplePlan = useCallback(async () => {
    const now = new Date();
    const createdIds: number[] = [];
    try {
      for (const item of SAMPLE_PLAN) {
        const created = await api.createTask({
          title: item.title,
          course: item.course,
          priority: item.priority,
          hours: item.hours,
          due: item.daysLeft === null ? "Not set" : dateInDays(item.daysLeft, now),
        });
        createdIds.push(created.id);
        setTasks((current) => [created, ...current]);
      }

      const arrows = SAMPLE_PLAN.flatMap((item, index) =>
        item.after.map((first) => ({ before: createdIds[first], after: createdIds[index] }))
      );
      saveDependencies([...getDependencies(), ...arrows]);
      notify(`Sample assignments loaded: ${createdIds.length} assignments and ${arrows.length} prerequisites`);
    } catch (error) {
      notify(errorMessage(error, "Unable to load the sample assignments."), "error");
    } finally {
      setRevision((value) => value + 1);
    }
  }, [notify]);
  const closeNewTask = useCallback(() => setModalOpen(false), []);

  const value = useMemo<TasksContextValue>(
    () => ({
      tasks,
      loading,
      loadError,
      busyTaskId,
      revision,
      refresh,
      createTask,
      updateStatus,
      deleteTask,
      openNewTask,
      loadSamplePlan,
      notify,
    }),
    [tasks, loading, loadError, busyTaskId, revision, refresh, createTask, updateStatus, deleteTask, openNewTask, loadSamplePlan, notify]
  );

  return (
    <TasksContext value={value}>
      {children}

      {isModalOpen && <NewTaskModal onClose={closeNewTask} onCreate={createTask} />}

      {toast && (
        <div className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-24">
          <div
            key={toast.id}
            role="status"
            className={`toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-panel px-4 py-3 text-sm text-fg shadow-2xl shadow-black/30 ${
              toast.tone === "success" ? "border-success/40" : "border-danger/40"
            }`}
          >
            {toast.tone === "success" ? (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success-fg" />
            ) : (
              <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger-fg" />
            )}
            <span className="wrap-anywhere min-w-0 flex-1">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="-mr-1 rounded-md p-0.5 text-muted hover:text-fg"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </TasksContext>
  );
}
