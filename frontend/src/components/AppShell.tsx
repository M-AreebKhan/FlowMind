"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, FolderOpen, GraduationCap, Plus, RefreshCw, Route, Sun } from "lucide-react";
import { ChatAssistant } from "./ChatAssistant";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { useTasks } from "./TasksProvider";
import { button } from "./ui";

/**
 * The frame around every page: the sidebar on desktop, a top bar on phones.
 * FlowMind has three pages, and the order is the order you use them in:
 *   Today (what to do now) -> Assignments (add & track) -> Plan (prerequisites & plan)
 *   + Notes (course folders, PDFs and AI study notes)
 */
const NAV_ITEMS = [
  { href: "/", label: "Today", hint: "What to do next", icon: Sun },
  // `short` is used in the phone top bar, where four full names do not fit.
  { href: "/assignments", label: "Assignments", short: "Tasks", hint: "Add and track", icon: BookOpen },
  { href: "/plan", label: "Plan", hint: "Prerequisites and plan", icon: Route },
  { href: "/notes", label: "Notes", hint: "Course folders and PDFs", icon: FolderOpen },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { tasks, loading, loadError, openNewTask, refresh } = useTasks();
  const openCount = tasks.filter((task) => task.status !== "Completed").length;

  return (
    <div className="min-h-screen">
      {/* ---------- Desktop sidebar ---------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-panel/75 backdrop-blur-xl md:flex">
        <Brand />

        <div className="px-4">
          <button type="button" onClick={openNewTask} className={`${button.primary} w-full`}>
            <Plus size={17} />
            New assignment
          </button>
        </div>

        <nav aria-label="Main" className="thin-scroll mt-7 min-h-0 flex-1 overflow-y-auto px-3">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Workspace</p>
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
                      active ? "bg-accent/12 text-fg" : "text-muted hover:bg-fg/[0.04] hover:text-fg"
                    }`}
                  >
                    {/* Gradient bar on the left of the active page */}
                    {active && (
                      <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-linear-to-b from-accent to-accent-2" />
                    )}
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                        active
                          ? "bg-linear-to-br from-accent to-accent-2 text-on-accent shadow-md shadow-accent/30"
                          : "bg-fg/[0.05] text-muted group-hover:text-fg"
                      }`}
                    >
                      <Icon size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.label}</span>
                      <span className="block truncate text-[11px] text-subtle">{item.hint}</span>
                    </span>
                    {item.href === "/assignments" && !loading && (
                      <span
                        className="rounded-md bg-fg/[0.07] px-1.5 py-0.5 text-[11px] tabular-nums text-fg-soft"
                        title="Assignments still to do"
                      >
                        {openCount}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-3 p-4">
          <div>
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Theme</p>
            <ThemeSwitcher />
          </div>
          <BackendStatus loading={loading} error={loadError} onRetry={() => void refresh()} />
        </div>
      </aside>

      {/* ---------- Phone top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl md:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <Brand compact />
          <div className="flex min-w-0 items-center gap-2">
            <ThemeSwitcher compact />
            <button type="button" onClick={openNewTask} className={`${button.primary} h-9 px-3`} aria-label="New assignment">
              <Plus size={16} />
              <span className="hidden min-[400px]:inline">New assignment</span>
            </button>
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 px-3 pb-2">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-center text-sm font-medium transition ${
                  active ? "bg-accent/15 text-fg" : "text-muted hover:bg-fg/[0.04]"
                }`}
              >
                {"short" in item ? item.short : item.label}
              </Link>
            );
          })}
        </nav>
        {loadError && (
          <p className="border-t border-danger/25 bg-danger/10 px-4 py-2 text-xs text-danger-fg">
            Backend offline. Start FastAPI, then{" "}
            <button type="button" onClick={() => void refresh()} className="font-semibold underline underline-offset-2">
              retry
            </button>
            .
          </p>
        )}
      </header>

      {/* ---------- Page content ---------- */}
      <div className="md:pl-64">
        <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-24 md:pt-10 lg:px-8">{children}</main>
      </div>

      {/* AI study coach: floating button + chat panel, on every page */}
      <ChatAssistant />
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={`flex min-w-0 items-center gap-3 ${compact ? "" : "h-20 px-5"}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-accent to-accent-2 text-on-accent shadow-lg shadow-accent/30">
        <GraduationCap size={19} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold tracking-tight text-fg">FlowMind</span>
        {!compact && <span className="block truncate text-[11px] text-subtle">Assignments, plans and notes</span>}
      </span>
    </Link>
  );
}

/** Shows whether the FastAPI backend answered (instead of always saying "connected"). */
function BackendStatus({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  const state = loading ? "checking" : error ? "offline" : "online";
  const label = {
    checking: "Connecting to backend…",
    offline: "Backend offline",
    online: "Backend connected",
  }[state];
  const dot = {
    checking: "bg-subtle animate-pulse",
    offline: "bg-danger",
    online: "bg-success shadow-[0_0_0_3px] shadow-success/20",
  }[state];

  return (
    <div className="rounded-xl border border-line bg-fg/[0.02] p-3">
      <div className="flex items-center gap-2 text-xs">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        <span className="min-w-0 flex-1 truncate font-medium text-fg-soft">{label}</span>
        {state === "offline" && (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-1 text-muted hover:text-fg"
            aria-label="Retry connection"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        )}
      </div>
      <p className="mt-1 truncate pl-4 text-[11px] text-subtle">
        {state === "offline" ? (
          <>
            Run <code className="font-mono text-muted">uvicorn main:app --reload</code>
          </>
        ) : (
          "FastAPI + SQLAlchemy"
        )}
      </p>
    </div>
  );
}
