// Small building blocks shared by every page, so all pages look the same.

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { Priority, Status } from "@/lib/types";

// ---------------------------------------------------------------------------
// Buttons (class names, so they work on <button> and on <Link>)
// ---------------------------------------------------------------------------

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 " +
  "disabled:cursor-not-allowed disabled:opacity-45";

export const button = {
  primary: `${buttonBase} h-10 whitespace-nowrap bg-violet-600 px-4 text-white shadow-lg shadow-violet-950/40 hover:bg-violet-500`,
  secondary: `${buttonBase} h-10 whitespace-nowrap border border-line bg-white/[0.03] px-4 text-slate-200 hover:bg-white/[0.07]`,
  ghost: `${buttonBase} h-9 whitespace-nowrap px-3 text-slate-400 hover:bg-white/[0.05] hover:text-slate-100`,
  icon: `${buttonBase} h-9 w-9 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100`,
  iconDanger: `${buttonBase} h-8 w-8 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300`,
};

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-panel shadow-sm shadow-black/20 ${className}`}>
      {children}
    </section>
  );
}

/** Card title row: optional step number or icon, title, subtitle and something on the right. */
export function CardHeader({
  title,
  description,
  icon: Icon,
  step,
  aside,
}: {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  step?: number;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {step !== undefined && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-sm font-semibold text-violet-300">
            {step}
          </span>
        )}
        {Icon && step === undefined && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-slate-300">
            <Icon size={16} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
          {description && <p className="mt-0.5 text-xs leading-5 text-slate-400">{description}</p>}
        </div>
      </div>
      {aside && <div className="flex shrink-0 flex-wrap items-center gap-2">{aside}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Labels and badges
// ---------------------------------------------------------------------------

/** Small label showing which data structure or algorithm powers a feature. */
export function DsaTag({ children }: { children: ReactNode }) {
  return (
    <span
      title="Data structure / algorithm used here"
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-violet-400/20 bg-violet-400/[0.08] px-2 py-0.5 font-mono text-[10.5px] font-medium text-violet-200"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
      {children}
    </span>
  );
}

/** Colours used where Tailwind classes cannot be used (the graph canvas). */
export const PRIORITY_HEX: Record<Priority, string> = {
  High: "#fb7185",
  Medium: "#fbbf24",
  Low: "#38bdf8",
};

const priorityStyles: Record<Priority, string> = {
  High: "bg-rose-500/10 text-rose-300 ring-rose-500/25",
  Medium: "bg-amber-500/10 text-amber-300 ring-amber-500/25",
  Low: "bg-sky-500/10 text-sky-300 ring-sky-500/25",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${priorityStyles[priority]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {priority}
    </span>
  );
}

export const statusStyles: Record<Status, string> = {
  Pending: "bg-slate-400/10 text-slate-300 ring-slate-400/25",
  "In Progress": "bg-violet-500/10 text-violet-300 ring-violet-500/25",
  Completed: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusStyles[status]}`}
    >
      {status}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

const alertStyles = {
  error: { box: "border-rose-500/25 bg-rose-500/[0.08] text-rose-200", icon: AlertCircle },
  success: { box: "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-200", icon: CheckCircle2 },
  info: { box: "border-sky-500/25 bg-sky-500/[0.07] text-sky-200", icon: Info },
};

export function Alert({
  tone,
  title,
  children,
  action,
  className = "",
}: {
  tone: keyof typeof alertStyles;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const style = alertStyles[tone];
  const Icon = style.icon;

  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${style.box} ${className}`}>
      <Icon size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        <div className={title ? "mt-0.5 opacity-85" : ""}>{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-white/[0.03] text-slate-400">
        <Icon size={22} />
      </span>
      <p className="text-sm font-medium text-slate-200">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
