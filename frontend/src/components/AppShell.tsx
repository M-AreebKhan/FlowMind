"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ListTodo, Network, Plus, RefreshCw, Workflow } from "lucide-react";
import { useTasks } from "./TasksProvider";
import { button } from "./ui";

/**
 * The frame around every page: the sidebar on desktop, a top bar on phones.
 * FlowMind has three pages, and the order is the order you use them in:
 *   Dashboard (overview) -> Tasks (create & track) -> Workflow (connect & plan)
 */
const NAV_ITEMS = [
  { href: "/", label: "Dashboard", hint: "Overview", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", hint: "Create and track", icon: ListTodo },
  { href: "/workflow", label: "Workflow", hint: "Connect and plan", icon: Workflow },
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-panel/80 backdrop-blur-xl md:flex">
        <Brand />

        <div className="px-4">
          <button type="button" onClick={openNewTask} className={`${button.primary} w-full`}>
            <Plus size={17} />
            New task
          </button>
        </div>

        <nav aria-label="Main" className="mt-7 flex-1 px-3">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Workspace
          </p>
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
                      active
                        ? "bg-violet-500/[0.14] text-white"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                        active ? "bg-violet-500/25 text-violet-200" : "bg-white/[0.04] text-slate-400 group-hover:text-slate-200"
                      }`}
                    >
                      <Icon size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-[11px] text-slate-500">{item.hint}</span>
                    </span>
                    {item.href === "/tasks" && !loading && (
                      <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] tabular-nums text-slate-300" title="Open tasks">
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
          <BackendStatus loading={loading} error={loadError} onRetry={() => void refresh()} />
          <p className="px-1 text-[11px] leading-5 text-slate-600">
            FlowMind · DSA + Software Engineering project
          </p>
        </div>
      </aside>

      {/* ---------- Phone top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl md:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <Brand compact />
          <button type="button" onClick={openNewTask} className={`${button.primary} h-9 px-3`}>
            <Plus size={16} />
            New task
          </button>
        </div>
        <nav aria-label="Main" className="flex gap-1 px-3 pb-2">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex-1 rounded-lg px-3 py-2 text-center text-sm font-medium transition ${
                  active ? "bg-violet-500/[0.16] text-white" : "text-slate-400 hover:bg-white/[0.04]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        {loadError && (
          <p className="border-t border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            Backend offline. Start FastAPI, then{" "}
            <button type="button" onClick={() => void refresh()} className="font-medium underline underline-offset-2">
              retry
            </button>
            .
          </p>
        )}
      </header>

      {/* ---------- Page content ---------- */}
      <div className="md:pl-64">
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 md:py-10 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-3 ${compact ? "" : "h-20 px-5"}`}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-900/40">
        <Network size={19} />
      </span>
      <span>
        <span className="block text-[15px] font-semibold tracking-tight text-white">FlowMind</span>
        {!compact && <span className="block text-[11px] text-slate-500">Smart workflow optimizer</span>}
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
    checking: "bg-slate-400 animate-pulse",
    offline: "bg-rose-400",
    online: "bg-emerald-400",
  }[state];

  return (
    <div className="rounded-xl border border-line bg-white/[0.02] p-3">
      <div className="flex items-center gap-2 text-xs">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        <span className="flex-1 font-medium text-slate-300">{label}</span>
        {state === "offline" && (
          <button type="button" onClick={onRetry} className="flex items-center gap-1 text-slate-400 hover:text-white" aria-label="Retry connection">
            <RefreshCw size={12} />
            Retry
          </button>
        )}
      </div>
      <p className="mt-1 pl-4 text-[11px] text-slate-500">
        {state === "offline" ? (
          <>
            Run <code className="font-mono text-slate-400">uvicorn main:app --reload</code>
          </>
        ) : (
          "FastAPI + SQLAlchemy"
        )}
      </p>
    </div>
  );
}
