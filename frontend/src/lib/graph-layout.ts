import type { Dependency } from "./types";

export type Point = { x: number; y: number };

const COLUMN_GAP = 270; // horizontal space between columns (node width is 210)
const ROW_GAP = 125; // vertical space between tasks in the same column
const LOOSE_PER_ROW = 3; // unconnected tasks are placed in a grid, 3 per row

/**
 * Decide where each task is drawn on the Workflow graph, so the arrows
 * read from left to right.
 *
 * Connected tasks get a COLUMN = the length of the longest chain of tasks
 * that must happen before them:
 *   column 0 -> tasks with no prerequisites
 *   column 1 -> tasks that only wait for column-0 tasks, and so on.
 *
 * We walk the graph in topological order, using the same in-degree idea as
 * Kahn's algorithm in backend/algorithms.py. This is ONLY for drawing the
 * graph; the real scheduling always happens in the backend.
 *
 * Tasks without any connection are placed in a simple grid underneath.
 */
export function layoutPositions(
  taskIds: number[],
  dependencies: Dependency[]
): Map<number, Point> {
  const known = new Set(taskIds);
  const edges = dependencies.filter(
    (dep) => known.has(dep.before) && known.has(dep.after)
  );

  // Tasks that appear in at least one connection.
  const connected = new Set<number>();
  for (const dep of edges) {
    connected.add(dep.before);
    connected.add(dep.after);
  }
  const connectedIds = taskIds.filter((id) => connected.has(id));
  const looseIds = taskIds.filter((id) => !connected.has(id));

  // 1. Build the adjacency list and in-degree table.
  const children = new Map<number, number[]>();
  const indegree = new Map<number, number>();
  const column = new Map<number, number>();
  for (const id of connectedIds) {
    children.set(id, []);
    indegree.set(id, 0);
    column.set(id, 0);
  }
  for (const { before, after } of edges) {
    children.get(before)?.push(after);
    indegree.set(after, (indegree.get(after) ?? 0) + 1);
  }

  // 2. Kahn-style walk: a child always sits at least one column right of its parent.
  const queue = connectedIds.filter((id) => indegree.get(id) === 0);
  while (queue.length > 0) {
    const id = queue.shift() as number;

    for (const child of children.get(id) ?? []) {
      column.set(child, Math.max(column.get(child) ?? 0, (column.get(id) ?? 0) + 1));
      indegree.set(child, (indegree.get(child) ?? 0) - 1);
      if (indegree.get(child) === 0) queue.push(child);
    }
  }
  // Tasks stuck in a loop never reach in-degree 0; they keep the column reached so far.

  // 3. Stack the tasks of each column from top to bottom.
  const positions = new Map<number, Point>();
  const rowsInColumn = new Map<number, number>();
  for (const id of connectedIds) {
    const col = column.get(id) ?? 0;
    const row = rowsInColumn.get(col) ?? 0;
    rowsInColumn.set(col, row + 1);
    positions.set(id, { x: col * COLUMN_GAP, y: row * ROW_GAP });
  }

  // 4. Unconnected tasks: a grid below the connected part.
  const tallestColumn = Math.max(0, ...rowsInColumn.values());
  const top = tallestColumn > 0 ? tallestColumn * ROW_GAP + 50 : 0;
  looseIds.forEach((id, index) => {
    positions.set(id, {
      x: (index % LOOSE_PER_ROW) * COLUMN_GAP,
      y: top + Math.floor(index / LOOSE_PER_ROW) * ROW_GAP,
    });
  });

  return positions;
}
