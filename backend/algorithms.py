"""
FlowMind - DSA Engine
=====================

This file holds every Data Structure and Algorithm (DSA) used by FlowMind.
It has NO web or database code, so you can read and test it on its own:

    python algorithms.py        (runs the self-test at the bottom of this file)

How the app uses this file (main.py imports from here):

    Frontend (Next.js) --HTTP--> main.py (FastAPI routes) --calls--> algorithms.py

    #  Name                 Data structure / algorithm         Used by (API route)
    -  -------------------  ---------------------------------  ---------------------------
    1  ActivityLinkedList   Singly Linked List                 GET  /activity-history
    2  TaskBST              Binary Search Tree                 GET  /bst/search/{task_id}
                                                               GET  /bst/inorder
    3  ActionStack          Stack (LIFO)                       not called by a route yet
                                                               (the Undo button on the
                                                               Workflow page uses the same
                                                               idea in TypeScript:
                                                               frontend/src/lib/stack.ts)
    4  build_graph          Directed Graph (adjacency list)    used inside 5 and 6
    5  topological_sort     Kahn's algorithm + cycle check     self-test / reference
    6  smart_schedule       Kahn's algorithm + Min-Heap        POST /smart-schedule

Big-O cheat sheet (n = tasks, V = vertices = tasks, E = edges = dependencies):

    Linked list append ............ O(1)   (we keep a pointer to the tail)
    Linked list to_list ........... O(n)
    BST search .................... O(h)   h = tree height, about log2(n) when balanced
    BST build_balanced ............ O(n)
    Stack push / pop / peek ....... O(1)
    Build graph ................... O(V + E)
    Topological sort .............. O(V + E)
    Smart schedule ................ O(V log V + E)
"""

import heapq
from collections import deque
from typing import Any


# Lower number = more important.
# Python's heapq is a MIN-heap: it always pops the SMALLEST value first,
# so "High" (0) tasks come out of the heap before "Medium" (1) and "Low" (2).
PRIORITY_RANK = {"High": 0, "Medium": 1, "Low": 2}


# =====================================================================
# DSA 1: SINGLY LINKED LIST  ->  task activity history
# =====================================================================
#
# Every time a task is created, changes status or is deleted, main.py calls
# activity_history.append(...). Each activity becomes a NODE, and every node
# points to the NEXT node:
#
#     head                                         tail
#      |                                            |
#      v                                            v
#   [Created #1] --> [Status changed #1] --> [Deleted #2] --> None
#
# Why keep a `tail` pointer?
#   Without it, every append would have to walk from the head to the last
#   node first (O(n)). With it, we jump straight to the end: O(1).
#
# Note: the list lives in memory, so it starts empty again whenever the
# backend restarts (the tasks themselves are safe in the database).


class HistoryNode:
    """One node of the linked list: the data + a pointer to the next node."""

    def __init__(self, data: dict):
        self.data = data    # the activity, e.g. {"action": "Created", "task_id": 1, ...}
        self.next = None    # the next node (None = this is the last node)


class ActivityLinkedList:
    """Singly linked list that keeps activities in the order they happened."""

    def __init__(self):
        self.head = None    # first (oldest) node
        self.tail = None    # last (newest) node
        self.length = 0     # node counter, so len() is O(1)

    def append(self, activity: dict):
        """Add an activity at the END of the list. Time: O(1)."""
        node = HistoryNode(activity)

        if self.head is None:
            # Empty list: the new node is both the first and the last node.
            self.head = node
            self.tail = node
        else:
            # Link the current last node to the new node,
            # then move the tail pointer forward to the new node.
            self.tail.next = node
            self.tail = node

        self.length += 1

    def to_list(self) -> list[dict]:
        """Walk from head to tail and collect every activity (oldest first). Time: O(n)."""
        result = []
        current = self.head

        while current is not None:          # stop when we walk off the end
            result.append(current.data)
            current = current.next          # follow the pointer to the next node

        return result

    def __len__(self):
        return self.length


# =====================================================================
# DSA 2: BINARY SEARCH TREE (BST)  ->  find a task by its ID
# =====================================================================
#
# The BST rule, true for EVERY node:
#     all IDs in the LEFT  subtree are SMALLER than the node's ID
#     all IDs in the RIGHT subtree are BIGGER  than the node's ID
#
# Example: task IDs 1..7 built with build_balanced():
#
#                 4
#               /   \
#              2     6
#             / \   / \
#            1   3 5   7
#
# Searching for 5:  5 > 4 go right  ->  5 < 6 go left  ->  5 == 5 found!
# Only 3 comparisons instead of checking all 7 tasks one by one.
#
# Why build_balanced() instead of calling insert() in a loop?
#   The database gives us IDs in increasing order (1, 2, 3, ...). If we
#   insert() them one by one, every new ID is bigger than all the others, so
#   it always goes RIGHT. The "tree" turns into one long chain:
#
#       1 -> 2 -> 3 -> 4 -> ... -> n       (height n, search is O(n))
#
#   That is no faster than a plain list, and the recursive insert() would even
#   crash with a RecursionError for about 1000+ tasks. build_balanced() always
#   picks the MIDDLE ID as the root, so the tree stays short
#   (height ~ log2 n) and search stays O(log n).


class BSTNode:
    """One node of the BST: a task plus links to the left and right child."""

    def __init__(self, task: dict):
        self.task = task          # the full task dictionary
        self.key = task["id"]     # the value we compare on (the task ID)
        self.left = None          # subtree with SMALLER IDs
        self.right = None         # subtree with BIGGER IDs


class TaskBST:
    """Binary Search Tree of tasks, ordered by task ID."""

    def __init__(self):
        self.root = None

    # ---------- building the tree ----------

    def insert(self, task: dict):
        """Insert one task. Time: O(h), where h is the current tree height."""
        self.root = self._insert(self.root, task)

    def _insert(self, node, task):
        # Reached an empty spot: this is where the new task belongs.
        if node is None:
            return BSTNode(task)

        task_id = task["id"]

        if task_id < node.key:
            node.left = self._insert(node.left, task)      # smaller -> go left
        elif task_id > node.key:
            node.right = self._insert(node.right, task)    # bigger  -> go right
        else:
            node.task = task                               # same ID -> replace the task

        return node

    def build_balanced(self, tasks_sorted_by_id: list[dict]):
        """
        Build a BALANCED tree from tasks that are already sorted by ID. Time: O(n).

        Divide and conquer:
          1. The middle task of the range becomes the root.
          2. The left half builds the left subtree.
          3. The right half builds the right subtree.
          4. Repeat until a range is empty.

        Example: IDs [1, 2, 3, 4, 5, 6, 7] -> root 4, left half [1, 2, 3] -> 2, ...
        """

        def build(low: int, high: int):
            if low > high:                      # empty range -> no node here
                return None

            middle = (low + high) // 2
            node = BSTNode(tasks_sorted_by_id[middle])
            node.left = build(low, middle - 1)      # everything smaller
            node.right = build(middle + 1, high)    # everything bigger
            return node

        self.root = build(0, len(tasks_sorted_by_id) - 1)

    # ---------- searching ----------

    def search(self, task_id: int):
        """Return the task with this ID, or None if it does not exist. Time: O(h)."""
        task, _path = self.search_with_path(task_id)
        return task

    def search_with_path(self, task_id: int) -> tuple[dict | None, list[int]]:
        """
        Search for a task AND remember every ID we compared with on the way.

        Returns (task or None, path). The frontend shows the path, e.g. [4, 6, 5],
        so you can see how the search moved down the tree.
        """
        path = []
        current = self.root

        while current is not None:
            path.append(current.key)

            if task_id == current.key:
                return current.task, path   # found it

            if task_id < current.key:
                current = current.left      # target is smaller -> go left
            else:
                current = current.right     # target is bigger  -> go right

        return None, path                   # walked off the tree -> not found

    # ---------- traversal and info ----------

    def inorder(self) -> list[dict]:
        """
        In-order traversal: Left subtree -> Node -> Right subtree.
        For a BST this visits the tasks in increasing ID order. Time: O(n).
        """
        result = []

        def visit(node):
            if node is None:
                return

            visit(node.left)            # 1. everything smaller first
            result.append(node.task)    # 2. then this node
            visit(node.right)           # 3. then everything bigger

        visit(self.root)
        return result

    def height(self) -> int:
        """Number of levels in the tree (empty tree = 0). Time: O(n)."""

        def measure(node):
            if node is None:
                return 0
            return 1 + max(measure(node.left), measure(node.right))

        return measure(self.root)


# =====================================================================
# DSA 3: STACK (LIFO = Last In, First Out)
# =====================================================================
#
# Think of a pile of plates: you can only add (push) or take (pop) the plate
# on TOP. The last thing pushed is the first thing popped. That is exactly
# what "Undo" needs, because the most recent action is undone first.
#
# This stack is built from linked nodes (no Python list):
#
#     top --> [3rd action] --> [2nd action] --> [1st action] --> None
#
# Where it is used: no API route calls ActionStack yet (it runs in the
# self-test below). The Undo button on the Workflow page uses the same stack
# idea, written in TypeScript: frontend/src/lib/stack.ts


class StackNode:
    """One plate in the pile: a value + a link to the plate below it."""

    def __init__(self, value: Any, next_node=None):
        self.value = value
        self.next = next_node


class ActionStack:
    """Stack built from linked nodes. All operations are O(1)."""

    def __init__(self):
        self.top = None
        self.length = 0

    def push(self, value: Any):
        """Put a value on top. The new node points to the old top. Time: O(1)."""
        self.top = StackNode(value, self.top)
        self.length += 1

    def pop(self):
        """Remove and return the top value. Time: O(1)."""
        if self.top is None:
            raise IndexError("Cannot undo: stack is empty.")

        value = self.top.value
        self.top = self.top.next    # the node below becomes the new top
        self.length -= 1
        return value

    def peek(self):
        """Look at the top value without removing it. Time: O(1)."""
        return self.top.value if self.top is not None else None

    def is_empty(self):
        return self.top is None

    def __len__(self):
        return self.length


# =====================================================================
# DSA 4: DIRECTED GRAPH (ADJACENCY LIST)
# =====================================================================
#
# Tasks are VERTICES. A dependency {"before": A, "after": B} is a DIRECTED
# EDGE A -> B, meaning "A must be finished before B can start".
#
# Example: Order(1) -> Payment(2) -> Dispatch(3)   and   Order(1) -> Packing(4)
#
#     graph (adjacency list)        indegree (arrows coming IN)
#     1: [2, 4]                     1: 0   <- no prerequisites, can start now
#     2: [3]                        2: 1
#     3: []                         3: 1
#     4: []                         4: 1
#
# The in-degree is the key to scheduling: a task is READY when its
# in-degree is 0, i.e. nothing is left that it has to wait for.


def build_graph(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, int]]
) -> tuple[dict[int, list[int]], dict[int, int]]:
    """
    Turn tasks + dependencies into (graph, indegree). Time: O(V + E).

    It also validates the input:
      - task IDs must be unique
      - both ends of every dependency must be existing tasks
      - a task cannot depend on itself
      - the same dependency twice is only counted once
    """
    task_ids = [task["id"] for task in tasks]

    if len(task_ids) != len(set(task_ids)):
        raise ValueError("Duplicate task IDs are not allowed.")

    task_id_set = set(task_ids)                         # fast O(1) "does this task exist?"
    graph = {task_id: [] for task_id in task_ids}       # every task starts with no outgoing edges
    indegree = {task_id: 0 for task_id in task_ids}     # ...and no incoming edges
    seen_edges = set()                                  # remembers edges we already added

    for dependency in dependencies:
        before = dependency["before"]
        after = dependency["after"]

        if before not in task_id_set or after not in task_id_set:
            raise ValueError(
                f"Invalid dependency: {before} -> {after}. "
                "Both tasks must exist."
            )

        if before == after:
            raise ValueError(
                f"Task {before} cannot depend on itself."
            )

        edge = (before, after)

        if edge in seen_edges:
            continue                    # duplicate edge -> skip it

        seen_edges.add(edge)
        graph[before].append(after)     # add the arrow  before -> after
        indegree[after] += 1            # `after` now waits for one more task

    return graph, indegree


# =====================================================================
# DSA 5: TOPOLOGICAL SORT (KAHN'S ALGORITHM) + CYCLE DETECTION
# =====================================================================
#
# Goal: put the tasks in an order where every task comes AFTER all of its
# prerequisites.
#
# Kahn's algorithm, step by step:
#   1. Put every task with in-degree 0 (no prerequisites) into a queue.
#   2. Take a task out of the queue and add it to the result.
#   3. "Finish" that task: every task that was waiting for it now waits for
#      one task less (in-degree - 1). If a task reaches in-degree 0, all of
#      its prerequisites are done, so it goes into the queue.
#   4. Repeat 2-3 until the queue is empty.
#
# Cycle detection comes for free:
#   If A waits for B and B waits for A, neither ever reaches in-degree 0, so
#   neither ever enters the queue. If the result is shorter than the task
#   list, the graph has a cycle (circular dependency) and NO valid order exists.
#
# The API uses the priority-aware version in DSA 6 (smart_schedule).
# This plain version is kept for reference and is used in the self-test.


class CircularDependencyError(ValueError):
    """
    Raised when the dependencies form a loop (for example A -> B -> A).

    `blocked_task_ids` lists every task that could never be scheduled: the
    tasks inside the loop plus any task that waits for them. main.py sends
    this list to the frontend, which highlights those tasks in red.
    """

    def __init__(self, message: str, blocked_task_ids: list[int]):
        super().__init__(message)
        self.blocked_task_ids = blocked_task_ids


def topological_sort(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, int]]
) -> list[int]:
    """Return task IDs in a valid order (plain FIFO queue). Time: O(V + E)."""

    graph, indegree = build_graph(tasks, dependencies)

    # Step 1: every task with no prerequisites can start right away.
    queue = deque(
        task_id
        for task_id, degree in indegree.items()
        if degree == 0
    )

    result = []

    while queue:
        # Step 2: take the next ready task.
        # (deque.popleft() is O(1); list.pop(0) would be O(n).)
        current = queue.popleft()
        result.append(current)

        # Step 3: "finish" it, so its neighbours wait for one task less.
        for neighbor in graph[current]:
            indegree[neighbor] -= 1

            if indegree[neighbor] == 0:
                queue.append(neighbor)      # all prerequisites done -> ready

    # Cycle check: some tasks never became ready.
    if len(result) != len(tasks):
        raise CircularDependencyError(
            "Circular dependency detected! "
            "Workflow cannot be scheduled.",
            blocked_task_ids=[
                task_id for task_id, degree in indegree.items() if degree > 0
            ],
        )

    return result


# =====================================================================
# DSA 6: SMART SCHEDULE = KAHN'S ALGORITHM + MIN-HEAP (PRIORITY QUEUE)
# =====================================================================
#
# Plain Kahn's algorithm (DSA 5) uses a normal queue, so when several tasks
# are ready at the same time it takes them in arrival order. FlowMind keeps
# the ready tasks in a MIN-HEAP instead, so among all tasks that are ALLOWED
# to start, the MOST IMPORTANT one is always picked first.
#
# Each heap item is a tuple:  (priority_rank, task_id)
#   - priority_rank: High = 0, Medium = 1, Low = 2  (smallest is popped first)
#   - task_id: tie-breaker. Same priority -> the older task (smaller ID) first.
#
# Example: 1 Order (Low), 2 Payment (High), 3 Email (Medium), 4 Dispatch (High)
#          dependencies: 1 -> 2 and 2 -> 4
#
#     ready heap (shown sorted)   pop          becomes ready
#     [(1, 3), (2, 1)]            3 Email      -
#     [(2, 1)]                    1 Order      2 Payment
#     [(0, 2)]                    2 Payment    4 Dispatch
#     [(0, 4)]                    4 Dispatch   -
#
#     Result: 3, 1, 2, 4
#     Email jumps ahead of Order because it has a higher priority, but
#     Payment and Dispatch (both High) still wait for their prerequisites.
#     Dependencies always win over priority.
#
# Time: O(V log V + E)
#   - every task is pushed and popped once:  V x O(log V)
#   - every dependency edge is looked at once: O(E)


def smart_schedule(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, int]]
) -> dict[str, Any]:
    """Build the priority-aware execution plan that the Workflow page shows."""

    # Step 0: build the directed graph + in-degree table (DSA 4).
    graph, indegree = build_graph(tasks, dependencies)

    # Quick lookup: task ID -> full task dict.
    task_map = {
        task["id"]: task
        for task in tasks
    }

    # Step 1: push every task with no prerequisites into the min-heap.
    ready_heap = []

    for task_id, degree in indegree.items():
        if degree == 0:
            task = task_map[task_id]

            heapq.heappush(
                ready_heap,
                (
                    PRIORITY_RANK.get(
                        task.get("priority", "Medium"), 1
                    ),
                    task_id
                )
            )

    scheduled_tasks = []    # detailed rows for the UI
    execution_order = []    # just the IDs, in order

    while ready_heap:
        # Step 2: pop the MOST IMPORTANT ready task (smallest rank). O(log V)
        _, task_id = heapq.heappop(ready_heap)
        task = task_map[task_id]

        execution_order.append(task_id)

        scheduled_tasks.append({
            "order": len(execution_order),
            "id": task_id,
            "title": task["title"],
            "priority": task.get("priority", "Medium"),
            "department": task.get("department", "General"),
        })

        # Step 3: "finish" it. Tasks waiting for it lose one prerequisite;
        # any task that reaches in-degree 0 is ready -> push it into the heap.
        for neighbor in graph[task_id]:
            indegree[neighbor] -= 1

            if indegree[neighbor] == 0:
                next_task = task_map[neighbor]

                heapq.heappush(
                    ready_heap,
                    (
                        PRIORITY_RANK.get(
                            next_task.get("priority", "Medium"), 1
                        ),
                        neighbor
                    )
                )

    # Cycle check (same idea as DSA 5): some tasks never became ready.
    if len(execution_order) != len(tasks):
        raise CircularDependencyError(
            "Circular dependency detected! "
            "Please fix the workflow dependencies.",
            blocked_task_ids=[
                task_id for task_id, degree in indegree.items() if degree > 0
            ],
        )

    return {
        "algorithm": "Priority-Aware Topological Sort",
        "total_tasks": len(tasks),
        "total_dependencies": len({
            (dep["before"], dep["after"])
            for dep in dependencies
        }),
        "execution_order": execution_order,
        "schedule": scheduled_tasks,
        "complexity": "O(V log V + E)"
    }


# =====================================================================
# DSA SELF-TEST   (run:  python algorithms.py)
# =====================================================================

if __name__ == "__main__":
    print("FLOWMIND DSA ENGINE TEST")
    print("=" * 40)

    tasks = [
        {"id": 1, "title": "Order", "priority": "Low"},
        {"id": 2, "title": "Payment", "priority": "High"},
        {"id": 3, "title": "Email", "priority": "Medium"},
        {"id": 4, "title": "Dispatch", "priority": "High"},
    ]

    deps = [
        {"before": 1, "after": 2},
        {"before": 2, "after": 4},
    ]

    print("\n1. Topological Sort (plain queue):")
    plain_order = topological_sort(tasks, deps)
    print(plain_order)
    assert plain_order == [1, 3, 2, 4]

    print("\n2. Smart Schedule (min-heap by priority):")
    smart_order = smart_schedule(tasks, deps)["execution_order"]
    print(smart_order)
    assert smart_order == [3, 1, 2, 4]

    print("\n3. Cycle Detection (adding 4 -> 1 creates a loop):")
    try:
        smart_schedule(tasks, deps + [{"before": 4, "after": 1}])
    except CircularDependencyError as error:
        print("Caught:", error)
        print("Blocked tasks:", error.blocked_task_ids)
        assert sorted(error.blocked_task_ids) == [1, 2, 4]
    else:
        raise AssertionError("The cycle was not detected")

    print("\n4. Linked List:")
    history = ActivityLinkedList()
    history.append({"action": "Created Task 1"})
    history.append({"action": "Completed Task 1"})
    print(history.to_list(), "| length:", len(history))
    assert len(history) == 2
    assert history.to_list()[0]["action"] == "Created Task 1"

    print("\n5. Binary Search Tree:")
    tree = TaskBST()
    tree.build_balanced(sorted(tasks, key=lambda task: task["id"]))
    found, path = tree.search_with_path(4)
    print("Search ID 4:", found["title"], "| path:", path)
    print("Inorder IDs:", [t["id"] for t in tree.inorder()])
    print("Tree height:", tree.height())
    assert found["id"] == 4
    assert [t["id"] for t in tree.inorder()] == [1, 2, 3, 4]
    assert tree.search(99) is None

    print("\n6. Stack:")
    stack = ActionStack()
    stack.push("Added dependency 1 -> 2")
    stack.push("Added dependency 2 -> 4")
    undone = stack.pop()
    print("Undo:", undone, "| still on stack:", len(stack))
    assert undone == "Added dependency 2 -> 4"
    assert len(stack) == 1

    print("\nALL DSA SELF-TESTS PASSED!")
