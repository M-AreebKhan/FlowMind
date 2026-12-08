"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Panel,
  Position,
  ReactFlow,
  applyNodeChanges,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { LayoutGrid } from "lucide-react";
import { layoutPositions } from "@/lib/graph-layout";
import { THEMES, useTheme } from "@/lib/theme";
import type { Dependency, Task } from "@/lib/types";
import { PRIORITY_COLOR, PriorityBadge, formatHours } from "../ui";

/**
 * The interactive graph on the Plan page (drawn with React Flow).
 *   - every open assignment is a NODE (vertex)
 *   - every prerequisite is an ARROW (directed edge)
 * Dragging from a node's right dot to another node's left dot calls onConnect.
 */

type TaskNodeData = {
  task: Task;
  order: number | null; // step number in the generated plan (null = no plan yet)
  blocked: boolean; // true when the assignment is stuck in a circular dependency
  critical: boolean; // true when the assignment is on the critical path
};

type TaskFlowNode = Node<TaskNodeData, "task">;

/** How one assignment looks on the graph. */
function TaskNode({ data, selected }: NodeProps<TaskFlowNode>) {
  const { task, order, blocked, critical } = data;

  return (
    <div
      className={`w-[210px] rounded-xl border bg-panel px-3 py-2.5 shadow-lg shadow-black/20 transition-colors ${
        blocked
          ? "border-danger/70 ring-2 ring-danger/25"
          : selected
            ? "border-accent ring-2 ring-accent/25"
            : critical
              ? "border-warning/70 ring-2 ring-warning/20"
              : order !== null
              ? "border-success/50"
              : "border-line-strong"
      }`}
      style={{ borderLeftColor: PRIORITY_COLOR[task.priority], borderLeftWidth: 3 }}
    >
      {/* Left dot: arrows END here ("this assignment needs ... first") */}
      <Handle type="target" position={Position.Left} />

      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[10px] text-subtle">
          #{task.id} · {task.course}
        </span>
        {blocked ? (
          <span className="shrink-0 rounded-md bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger-fg">
            In a loop
          </span>
        ) : order !== null ? (
          <span className="shrink-0 rounded-md bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success-fg">
            Step {order}
          </span>
        ) : null}
      </div>

      <p className="wrap-anywhere mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug text-fg" title={task.title}>
        {task.title}
      </p>

      <div className="mt-2.5 flex items-center gap-2">
        <PriorityBadge priority={task.priority} />
        <span className="text-[10px] font-medium tabular-nums text-fg-soft">{formatHours(task.hours)}</span>
        {critical && <span className="text-[10px] font-semibold text-warning-fg">Critical</span>}
        {task.status === "In Progress" && !critical && (
          <span className="text-[10px] font-medium text-accent-fg">In progress</span>
        )}
      </div>

      {/* Right dot: arrows START here ("finish this before ...") */}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes: NodeTypes = { task: TaskNode };

export function WorkflowGraph({
  tasks,
  dependencies,
  orderById,
  blockedIds,
  criticalIds,
  criticalEdges,
  onConnect,
  onAutoArrange,
}: {
  tasks: Task[];
  dependencies: Dependency[];
  orderById: Map<number, number>;
  blockedIds: Set<number>;
  criticalIds: Set<number>; // assignments on the critical path
  criticalEdges: Set<string>; // its arrows, as "before->after"
  onConnect: (before: number, after: number) => void;
  onAutoArrange: () => void;
}) {
  // React Flow has its own light/dark styles; follow the active FlowMind theme.
  const theme = useTheme();
  const isDark = THEMES.find((item) => item.id === theme)?.dark ?? true;

  // Node positions are calculated once, when this component appears.
  // The page re-creates it (new React `key`) when tasks are added or removed,
  // or when "Auto-arrange" is pressed.
  const [nodes, setNodes] = useState<TaskFlowNode[]>(() => {
    const positions = layoutPositions(
      tasks.map((task) => task.id),
      dependencies
    );
    return tasks.map((task) => ({
      id: String(task.id),
      type: "task",
      position: positions.get(task.id) ?? { x: 0, y: 0 },
      data: { task, order: null, blocked: false, critical: false },
    }));
  });

  // Dragging a node produces "changes"; applying them moves the node.
  const onNodesChange = useCallback(
    (changes: NodeChange<TaskFlowNode>[]) => setNodes((current) => applyNodeChanges(changes, current)),
    []
  );

  // Put the latest task details and plan results on every node.
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const displayNodes = useMemo(
    () =>
      nodes.map((node) => {
        const id = Number(node.id);
        return {
          ...node,
          data: {
            task: taskById.get(id) ?? node.data.task,
            order: orderById.get(id) ?? null,
            blocked: blockedIds.has(id),
            critical: criticalIds.has(id),
          },
        };
      }),
    [nodes, taskById, orderById, blockedIds, criticalIds]
  );

  // Every prerequisite becomes an arrow. Arrows inside a loop turn red;
  // arrows on the critical path turn orange and thicker.
  const edges = useMemo<Edge[]>(
    () =>
      dependencies.map((dep) => {
        const inLoop = blockedIds.has(dep.before) && blockedIds.has(dep.after);
        const critical = criticalEdges.has(`${dep.before}->${dep.after}`);
        const color = inLoop ? "var(--danger)" : critical ? "var(--warning)" : "var(--accent)";
        return {
          id: `${dep.before}->${dep.after}`,
          source: String(dep.before),
          target: String(dep.after),
          animated: !inLoop,
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
          style: { stroke: color, strokeWidth: critical ? 3 : 2 },
        };
      }),
    [dependencies, blockedIds, criticalEdges]
  );

  const handleConnect = useCallback(
    (connection: Connection) => onConnect(Number(connection.source), Number(connection.target)),
    [onConnect]
  );

  return (
    <ReactFlow<TaskFlowNode, Edge>
      nodes={displayNodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onConnect={handleConnect}
      isValidConnection={(connection) => connection.source !== connection.target}
      deleteKeyCode={null}
      // The mouse wheel scrolls the page; zoom with the +/- buttons, a pinch or Ctrl + wheel.
      zoomOnScroll={false}
      preventScrolling={false}
      fitView
      fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
      minZoom={0.25}
      colorMode={isDark ? "dark" : "light"}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} size={1.2} color="var(--line-strong)" />
      <Controls showInteractive={false} position="bottom-left" />
      <Panel position="top-right">
        <button
          type="button"
          onClick={onAutoArrange}
          title="Line the assignments up from left to right in prerequisite order"
          className="flex items-center gap-1.5 rounded-lg border border-line-strong bg-panel/90 px-2.5 py-1.5 text-xs font-medium text-fg shadow-lg backdrop-blur transition hover:border-accent/50 hover:text-accent-fg"
        >
          <LayoutGrid size={14} />
          Auto-arrange
        </button>
      </Panel>
    </ReactFlow>
  );
}
