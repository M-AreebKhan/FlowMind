"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { DEPARTMENTS, PRIORITIES, type NewTaskInput, type Priority } from "@/lib/types";
import { button } from "./ui";

const EMPTY_FORM: NewTaskInput = {
  title: "",
  department: "Sales",
  assignee: "",
  priority: "Medium",
  due: "",
};

const priorityChoice: Record<Priority, string> = {
  High: "border-rose-500/50 bg-rose-500/15 text-rose-200",
  Medium: "border-amber-500/50 bg-amber-500/15 text-amber-200",
  Low: "border-sky-500/50 bg-sky-500/15 text-sky-200",
};

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-raised px-3.5 text-sm text-slate-100 outline-none transition " +
  "placeholder:text-slate-500 focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20";

/** The "New task" dialog. Opened from the sidebar, the Dashboard or the Tasks page. */
export function NewTaskModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (input: NewTaskInput) => Promise<unknown>;
}) {
  const [form, setForm] = useState<NewTaskInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  // Close with the Escape key.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  function update<K extends keyof NewTaskInput>(key: K, value: NewTaskInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.title.trim() || saving) return;

    setSaving(true);
    setError("");

    try {
      await onCreate({
        title: form.title.trim(),
        department: form.department,
        assignee: form.assignee.trim() || "Unassigned",
        priority: form.priority,
        due: form.due || "Not set",
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Unable to create the task."));
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        // Clicking the dark background (not the dialog itself) closes it.
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="w-full max-w-lg rounded-2xl border border-line bg-panel shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold text-white">
              New task
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Saved to the database. You can connect it to other tasks on the Workflow page.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className={button.icon}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(event) => void submit(event)} className="space-y-5 px-6 py-5">
          <div>
            <label htmlFor={`${id}-name`} className="mb-1.5 block text-xs font-medium text-slate-300">
              Task name
            </label>
            <input
              id={`${id}-name`}
              required
              autoFocus
              maxLength={200}
              value={form.title}
              onChange={(event) => update("title", event.target.value)}
              placeholder="e.g. Verify customer payment"
              className={inputClass}
            />
          </div>

          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-slate-300">Priority</legend>
            <div className="grid grid-cols-3 gap-2">
              {PRIORITIES.map((priority) => (
                <button
                  key={priority}
                  type="button"
                  aria-pressed={form.priority === priority}
                  onClick={() => update("priority", priority)}
                  className={`h-10 rounded-xl border text-sm font-medium transition ${
                    form.priority === priority
                      ? priorityChoice[priority]
                      : "border-line bg-raised text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {priority}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-slate-500">
              When several tasks are ready at the same time, the scheduler&apos;s min-heap runs higher priority first.
            </p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-dept`} className="mb-1.5 block text-xs font-medium text-slate-300">
                Department
              </label>
              <select
                id={`${id}-dept`}
                value={form.department}
                onChange={(event) => update("department", event.target.value)}
                className={inputClass}
              >
                {DEPARTMENTS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${id}-due`} className="mb-1.5 block text-xs font-medium text-slate-300">
                Due date <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id={`${id}-due`}
                type="date"
                value={form.due}
                onChange={(event) => update("due", event.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${id}-who`} className="mb-1.5 block text-xs font-medium text-slate-300">
              Assignee <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <input
              id={`${id}-who`}
              maxLength={100}
              value={form.assignee}
              onChange={(event) => update("assignee", event.target.value)}
              placeholder="e.g. Ali"
              className={inputClass}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-line pt-5">
            <button type="button" onClick={onClose} disabled={saving} className={button.secondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving || !form.title.trim()} className={button.primary}>
              {saving && <Loader2 size={16} className="animate-spin" />}
              {saving ? "Saving..." : "Create task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
