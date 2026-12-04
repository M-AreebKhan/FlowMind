"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { DEPARTMENTS, PRIORITIES, type NewTaskInput, type Priority } from "@/lib/types";
import { button, inputClass } from "./ui";

const EMPTY_FORM: NewTaskInput = {
  title: "",
  department: "Sales",
  assignee: "",
  priority: "Medium",
  due: "",
};

const priorityChoice: Record<Priority, string> = {
  High: "border-danger/50 bg-danger/12 text-danger-fg",
  Medium: "border-warning/50 bg-warning/12 text-warning-fg",
  Low: "border-info/50 bg-info/12 text-info-fg",
};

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        // Clicking the dark background (not the dialog itself) closes it.
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="fade-up flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl shadow-black/40"
      >
        {/* Gradient line on top of the dialog */}
        <div className="h-1 shrink-0 bg-linear-to-r from-accent to-accent-2" />

        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent-fg">
              <Sparkles size={18} />
            </span>
            <div className="min-w-0">
              <h2 id={`${id}-title`} className="text-lg font-semibold text-fg">
                New task
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Saved to the database. Connect it to other tasks on the Workflow page.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className={button.icon}>
            <X size={18} />
          </button>
        </div>

        {/* The form scrolls on short screens instead of overflowing. */}
        <form onSubmit={(event) => void submit(event)} className="thin-scroll min-h-0 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <label htmlFor={`${id}-name`} className="mb-1.5 block text-xs font-medium text-fg-soft">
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
              className={`${inputClass} h-11`}
            />
          </div>

          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-fg-soft">Priority</legend>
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
                      : "border-line bg-raised text-muted hover:text-fg"
                  }`}
                >
                  {priority}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-subtle">
              When several tasks are ready at the same time, the scheduler&apos;s min-heap runs higher priority first.
            </p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={`${id}-dept`} className="mb-1.5 block text-xs font-medium text-fg-soft">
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

            <div className="min-w-0">
              <label htmlFor={`${id}-due`} className="mb-1.5 block text-xs font-medium text-fg-soft">
                Due date <span className="font-normal text-subtle">(optional)</span>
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
            <label htmlFor={`${id}-who`} className="mb-1.5 block text-xs font-medium text-fg-soft">
              Assignee <span className="font-normal text-subtle">(optional)</span>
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
            <p role="alert" className="wrap-anywhere rounded-xl border border-danger/30 bg-danger/[0.08] px-3.5 py-2.5 text-sm text-danger-fg">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-5">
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
