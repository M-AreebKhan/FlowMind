// Small building blocks shared by every page, so all pages look the same.
// Colours come from the theme (see app/globals.css): bg-panel, text-fg,
// text-muted, bg-accent, text-danger-fg, ... so they change with the theme.

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { STATUS_LABEL, type Priority, type Status } from "@/lib/types";

// ---------------------------------------------------------------------------
// Buttons (class names, so they work on <button> and on <Link>)
// ---------------------------------------------------------------------------

const buttonBase =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 " +
  "disabled:pointer-events-none disabled:opacity-45";

export const button = {
  primary: `${buttonBase} h-10 bg-linear-to-r from-accent to-accent-2 px-4 text-on-accent shadow-lg shadow-accent/25 hover:brightness-110 active:brightness-95`,
  secondary: `${buttonBase} h-10 border border-line bg-panel px-4 text-fg-soft hover:border-line-strong hover:bg-raised hover:text-fg`,
  ghost: `${buttonBase} h-9 px-3 text-muted hover:bg-fg/[0.06] hover:text-fg`,
  icon: `${buttonBase} h-9 w-9 text-muted hover:bg-fg/[0.06] hover:text-fg`,
  iconDanger: `${buttonBase} h-8 w-8 text-subtle hover:bg-danger/10 hover:text-danger-fg`,
};

export const inputClass =
  "h-10 w-full min-w-0 rounded-xl border border-line bg-raised px-3.5 text-sm text-fg outline-none transition " +
  "placeholder:text-subtle focus:border-accent/70 focus:ring-2 focus:ring-accent/20";

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="fade-up mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        {eyebrow && (
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-accent-fg">{eyebrow}</p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">{description}</p>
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
    <section className={`min-w-0 rounded-2xl border border-line bg-panel/85 shadow-sm shadow-black/5 backdrop-blur-sm ${className}`}>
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
      {/* basis-56: the title keeps at least ~14rem; if the tags on the right do not fit, they move to a new line */}
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
        {step !== undefined && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-accent to-accent-2 text-sm font-semibold text-on-accent shadow-md shadow-accent/25">
            {step}
          </span>
        )}
        {Icon && step === undefined && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent-fg">
            <Icon size={15} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>}
        </div>
      </div>
      {aside && <div className="flex max-w-full flex-wrap items-center gap-2">{aside}</div>}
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
      className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-accent/25 bg-accent/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-accent-fg"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-linear-to-br from-accent to-accent-2" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Theme colours for places that need a real CSS colour (the graph canvas). */
export const PRIORITY_COLOR: Record<Priority, string> = {
  High: "var(--danger)",
  Medium: "var(--warning)",
  Low: "var(--info)",
};

const priorityStyles: Record<Priority, string> = {
  High: "bg-danger/12 text-danger-fg ring-danger/30",
  Medium: "bg-warning/12 text-warning-fg ring-warning/30",
  Low: "bg-info/12 text-info-fg ring-info/30",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${priorityStyles[priority]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {priority}
    </span>
  );
}

export const statusStyles: Record<Status, string> = {
  Pending: "bg-fg/[0.06] text-fg-soft ring-line-strong",
  "In Progress": "bg-accent/12 text-accent-fg ring-accent/30",
  Completed: "bg-success/12 text-success-fg ring-success/30",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusStyles[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Short name for a course: "Software Engineering" -> "SE", "Calculus" -> "CAL", "DSA" -> "DSA". */
export function courseShortName(course: string): string {
  const words = course.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/** Square badge with the course's short name. The colour comes from the name, so a course always has the same colour. */
export function CourseBadge({ course, size = 32 }: { course: string; size?: number }) {
  let hash = 0;
  for (const char of course.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) % 360;

  return (
    <span
      title={course}
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold tracking-tight"
      style={{
        width: size,
        height: size,
        backgroundColor: `hsl(${hash} 70% 50% / 0.16)`,
        color: `hsl(${hash} 75% var(--avatar-l))`,
      }}
    >
      {courseShortName(course)}
    </span>
  );
}

/** Study hours as text: 1 -> "1 h", 2.5 -> "2.5 h" */
export function formatHours(hours: number): string {
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
}

/** Thin horizontal bar, e.g. the share of tasks that are completed. */
export function ProgressBar({ value, tone = "accent" }: { value: number; tone?: "accent" | "success" | "muted" }) {
  const fill = {
    accent: "bg-linear-to-r from-accent to-accent-2",
    success: "bg-success",
    muted: "bg-subtle",
  }[tone];

  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-fg/[0.07]">
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${fill}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

const alertStyles = {
  error: { box: "border-danger/30 bg-danger/[0.08] text-danger-fg", icon: AlertCircle },
  success: { box: "border-success/30 bg-success/[0.08] text-success-fg", icon: CheckCircle2 },
  info: { box: "border-info/30 bg-info/[0.08] text-info-fg", icon: Info },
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
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-start gap-3 rounded-xl border p-4 text-sm ${style.box} ${className}`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" />
      <div className="wrap-anywhere min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>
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
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-accent/20 to-accent-2/20 text-accent-fg ring-1 ring-accent/20">
        <Icon size={22} />
      </span>
      <p className="text-sm font-semibold text-fg">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
