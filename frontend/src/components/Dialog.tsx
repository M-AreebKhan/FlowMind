"use client";

import { useEffect, useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { button } from "./ui";

/**
 * A pop-up window with a title, a scrolling body and a close button.
 * Closes with Escape or a click on the dark background (unless `busy`).
 */
export function Dialog({
  title,
  description,
  icon: Icon,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, busy]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="fade-up flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl shadow-black/40"
      >
        <div className="h-1 shrink-0 bg-linear-to-r from-accent to-accent-2" />
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent-fg">
                <Icon size={18} />
              </span>
            )}
            <div className="min-w-0">
              <h2 id={`${id}-title`} className="text-lg font-semibold text-fg">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className={button.icon}>
            <X size={18} />
          </button>
        </div>
        <div className="thin-scroll min-h-0 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
