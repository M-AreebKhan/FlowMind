import { useSyncExternalStore } from "react";
import type { Dependency } from "./types";

/**
 * Task connections (the graph edges) are saved in the browser's localStorage,
 * so they survive a page refresh. The backend does not store them: the
 * Workflow page sends them with every "Generate plan" request.
 *
 * This small store lets any component read the connections and re-render
 * when they change (React's useSyncExternalStore).
 */

// Same key as the old Graph Studio page, so connections saved before still load.
const STORAGE_KEY = "flowmind_graph_dependencies_v1";
const NO_DEPENDENCIES: Dependency[] = [];

let cache: Dependency[] = NO_DEPENDENCIES;
let cacheRaw: string | null = null;
let storageAvailable = true;
const listeners = new Set<() => void>();

function isDependency(value: unknown): value is Dependency {
  if (typeof value !== "object" || value === null) return false;

  const item = value as Record<string, unknown>;
  return (
    Number.isInteger(item.before) &&
    Number.isInteger(item.after) &&
    item.before !== item.after
  );
}

function parse(raw: string | null): Dependency[] {
  if (!raw) return NO_DEPENDENCIES;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return NO_DEPENDENCIES;

    // Keep valid items only, and drop duplicates.
    const seen = new Set<string>();
    return parsed.filter(isDependency).filter((dep) => {
      const key = `${dep.before}->${dep.after}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch {
    return NO_DEPENDENCIES;
  }
}

/**
 * The current connections. Returns the SAME array object until something
 * changes, which useSyncExternalStore needs to avoid endless re-renders.
 */
export function getDependencies(): Dependency[] {
  if (!storageAvailable) return cache;

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    storageAvailable = false; // e.g. storage blocked: keep working in memory
    return cache;
  }

  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cache = parse(raw);
  }
  return cache;
}

/** Replace all connections, save them, and notify every component that uses them. */
export function saveDependencies(next: Dependency[]): void {
  cache = next;
  cacheRaw = JSON.stringify(next);

  if (storageAvailable) {
    try {
      window.localStorage.setItem(STORAGE_KEY, cacheRaw);
    } catch {
      storageAvailable = false;
    }
  }

  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  // The "storage" event fires when another browser tab changes localStorage.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** React hook: the saved connections (empty on the server, which has no localStorage). */
export function useDependencies(): Dependency[] {
  return useSyncExternalStore(subscribe, getDependencies, () => NO_DEPENDENCIES);
}
