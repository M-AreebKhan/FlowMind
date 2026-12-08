"""
FlowMind - DSA Engine
=====================

This file holds every Data Structure and Algorithm (DSA) used by FlowMind,
a student workspace: assignments are vertices, prerequisites are edges, and
course notes are searched with an inverted index.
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
                            (earliest deadline first)
    7  critical_path        Longest path in a DAG (DP)         POST /smart-schedule
    8  InvertedIndex        Hash map: word -> notes            GET  /notes/search

Big-O cheat sheet (n = tasks, V = vertices = tasks, E = edges = dependencies):

    Linked list append ............ O(1)   (we keep a pointer to the tail)
    Linked list to_list ........... O(n)
    BST search .................... O(h)   h = tree height, about log2(n) when balanced
    BST build_balanced ............ O(n)
    Stack push / pop / peek ....... O(1)
    Build graph ................... O(V + E)
    Topological sort .............. O(V + E)
    Smart schedule ................ O(V log V + E)
    Critical path ................. O(V + E)
    Inverted index build .......... O(W)   W = words in all notes
    Inverted index search ......... O(k x p)  k = query words, p = notes per word
"""

import heapq
import re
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
# The API uses the deadline-aware version in DSA 6 (smart_schedule).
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
# This builds the study plan. Plain Kahn's algorithm (DSA 5) uses a normal
# queue, so when several topics are ready at the same time it takes them in
# arrival order. FlowMind keeps the ready topics in a MIN-HEAP instead, so
# among all topics you are ALLOWED to study now, the most URGENT one is
# always picked first.
#
# Each heap item is a tuple, compared from left to right:
#     (deadline, priority_rank, topic_id)
#   1. deadline: earliest deadline first ("EDF", a classic scheduling rule).
#      Dates are "YYYY-MM-DD" strings, which sort in date order.
#      Topics without a deadline use "9999-12-31", so they come last.
#   2. priority_rank: High = 0, Medium = 1, Low = 2 (same deadline -> more important first)
#   3. topic_id: final tie-breaker, the older topic (smaller ID) first
#
# Example (no deadlines, so only priority decides):
#   1 Arrays (Low), 2 Linked Lists (High), 3 Git basics (Medium), 4 Stacks (High)
#   prerequisites: 1 -> 2 and 2 -> 4
#
#     ready heap (shown sorted)        pop            becomes ready
#     [(.., 1, 3), (.., 2, 1)]         3 Git basics   -
#     [(.., 2, 1)]                     1 Arrays       2 Linked Lists
#     [(.., 0, 2)]                     2 Linked Lists 4 Stacks
#     [(.., 0, 4)]                     4 Stacks       -
#
#     Result: 3, 1, 2, 4
#     Git basics jumps ahead of Arrays (higher priority), but Linked Lists
#     and Stacks (both High) still wait for their prerequisites.
#     Prerequisites always win over deadline and priority.
#
# While popping, we also add up the study hours, so every topic gets a
# start and finish time ("hours 3 - 5 of your plan").
#
# Time: O(V log V + E)
#   - every topic is pushed and popped once:   V x O(log V)
#   - every prerequisite edge is looked at once: O(E)

NO_DEADLINE = "9999-12-31"


def deadline_of(task: dict[str, Any]) -> str:
    """The topic's deadline as "YYYY-MM-DD", or NO_DEADLINE if it has none."""
    due = str(task.get("due") or "")
    is_date = len(due) == 10 and due[4] == "-" and due[7] == "-" and due.replace("-", "").isdigit()
    return due if is_date else NO_DEADLINE


def heap_key(task: dict[str, Any]) -> tuple[str, int, int]:
    """What the min-heap compares: (deadline, priority rank, id)."""
    return (
        deadline_of(task),
        PRIORITY_RANK.get(task.get("priority", "Medium"), 1),
        task["id"],
    )


def smart_schedule(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, int]]
) -> dict[str, Any]:
    """Build the study plan that the Study Path and Today pages show."""

    # Step 0: build the directed graph + in-degree table (DSA 4).
    graph, indegree = build_graph(tasks, dependencies)

    # Quick lookup: topic ID -> full topic dict.
    task_map = {
        task["id"]: task
        for task in tasks
    }

    # Step 1: push every topic with no prerequisites into the min-heap.
    ready_heap = []

    for task_id, degree in indegree.items():
        if degree == 0:
            heapq.heappush(ready_heap, heap_key(task_map[task_id]))

    scheduled_tasks = []    # detailed rows for the UI
    execution_order = []    # just the IDs, in order
    elapsed_hours = 0.0     # running total of study hours

    while ready_heap:
        # Step 2: pop the MOST URGENT ready topic. O(log V)
        _, _, task_id = heapq.heappop(ready_heap)
        task = task_map[task_id]
        hours = float(task.get("hours") or 1)

        execution_order.append(task_id)

        scheduled_tasks.append({
            "order": len(execution_order),
            "id": task_id,
            "title": task["title"],
            "priority": task.get("priority", "Medium"),
            "course": task.get("course", "General"),
            "hours": hours,
            "due": task.get("due", "Not set"),
            "start_hour": elapsed_hours,
            "finish_hour": elapsed_hours + hours,
        })
        elapsed_hours += hours

        # Step 3: "finish" it. Topics waiting for it lose one prerequisite;
        # any topic that reaches in-degree 0 is ready -> push it into the heap.
        for neighbor in graph[task_id]:
            indegree[neighbor] -= 1

            if indegree[neighbor] == 0:
                heapq.heappush(ready_heap, heap_key(task_map[neighbor]))

    # Cycle check (same idea as DSA 5): some topics never became ready.
    if len(execution_order) != len(tasks):
        raise CircularDependencyError(
            "Circular dependency detected! "
            "Please fix the prerequisites.",
            blocked_task_ids=[
                task_id for task_id, degree in indegree.items() if degree > 0
            ],
        )

    # Step 4: the longest prerequisite chain (DSA 7).
    critical = critical_path(tasks, dependencies)
    critical_ids = set(critical["path"])
    for row in scheduled_tasks:
        row["on_critical_path"] = row["id"] in critical_ids

    return {
        "algorithm": "Deadline-first Topological Sort (Kahn + Min-Heap)",
        "total_tasks": len(tasks),
        "total_dependencies": len({
            (dep["before"], dep["after"])
            for dep in dependencies
        }),
        "total_hours": elapsed_hours,
        "execution_order": execution_order,
        "schedule": scheduled_tasks,
        "critical_path": critical["path"],
        "critical_hours": critical["hours"],
        "complexity": "O(V log V + E)"
    }


# =====================================================================
# DSA 7: CRITICAL PATH = LONGEST PATH IN A DAG (DYNAMIC PROGRAMMING)
# =====================================================================
#
# Every topic needs some study hours. The CRITICAL PATH is the chain of
# prerequisites with the most hours in total, for example:
#
#     Arrays (3h) -> Recursion (3h) -> Trees (4h) -> Graphs (4h)  = 14 hours
#
# Why it matters: these topics cannot be skipped or reordered, so the
# chain is the minimum time before you can reach its last topic. If you
# fall behind on a critical topic, everything after it is late too.
#
# How we find it (dynamic programming over a topological order):
#   best[t]   = most hours of any prerequisite chain that ENDS at topic t
#   parent[t] = the topic just before t on that chain
#
#   1. Start with best[t] = hours of t (a chain of just t itself).
#   2. Visit topics in topological order (prerequisites first, DSA 5).
#      For each arrow u -> v:  if best[u] + hours[v] > best[v],
#      then the chain through u is longer: best[v] = best[u] + hours[v]
#      and parent[v] = u.
#   3. The topic with the biggest best[] value ends the critical path.
#      Follow parent[] backwards to read the whole chain.
#
# Topological order guarantees best[u] is final before we use it.
# (Longest path is hard in graphs with cycles, but easy in a DAG.)
#
# Time: O(V + E)


def critical_path(
    tasks: list[dict[str, Any]],
    dependencies: list[dict[str, int]]
) -> dict[str, Any]:
    """Return {"path": [ids of the longest chain], "hours": its total hours}."""

    order = topological_sort(tasks, dependencies)        # raises on a cycle
    graph, _ = build_graph(tasks, dependencies)
    hours = {task["id"]: float(task.get("hours") or 1) for task in tasks}

    best = {task_id: hours[task_id] for task_id in order}
    parent = {task_id: None for task_id in order}

    for u in order:                     # prerequisites before the topics that need them
        for v in graph[u]:
            if best[u] + hours[v] > best[v]:
                best[v] = best[u] + hours[v]
                parent[v] = u

    if not order:
        return {"path": [], "hours": 0.0}

    # The chain ends at the topic with the most accumulated hours.
    end = max(order, key=lambda task_id: best[task_id])

    path = []
    current = end
    while current is not None:          # walk backwards along parent[]
        path.append(current)
        current = parent[current]
    path.reverse()

    return {"path": path, "hours": best[end]}


# =====================================================================
# DSA 8: INVERTED INDEX (HASH MAP)  ->  search your notes
# =====================================================================
#
# Searching notes the slow way means reading every note for every search.
# An INVERTED INDEX does the reading ONCE and remembers, for every word,
# which notes contain it and how often. It is the data structure behind
# search engines.
#
#     index = {                                   (a Python dict = hash map)
#         "stack":     {3: 4, 7: 1},              word -> {note id: times it appears}
#         "recursion": {3: 2},
#         "scrum":     {5: 6, 7: 2},
#     }
#
# Searching "stack recursion":
#   1. look up each word in the hash map: O(1) per word on average
#        stack -> {3, 7}      recursion -> {3}
#   2. keep the notes that contain EVERY word (set intersection) -> {3}
#   3. score = how many times the words appear (4 + 2 = 6); best score first
#
# Time: building is O(W) for W words in all notes. A search only touches the
# notes listed under its own words, not every note.

STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "is",
    "it", "of", "on", "or", "that", "the", "this", "to", "was", "with",
}


class InvertedIndex:
    """word -> {note id: count}. Built from note titles and contents."""

    def __init__(self):
        self.index: dict[str, dict[int, int]] = {}

    @staticmethod
    def words(text: str) -> list[str]:
        """Lowercase words and numbers, without very common words like "the"."""
        return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP_WORDS and len(w) > 1]

    def add(self, note_id: int, text: str):
        """Add every word of one note. Time: O(words in the note)."""
        for word in self.words(text):
            postings = self.index.setdefault(word, {})          # create the word's entry once
            postings[note_id] = postings.get(note_id, 0) + 1    # count how often it appears

    def search(self, query: str) -> list[tuple[int, int]]:
        """Notes containing ALL query words, as (note id, score), best first."""
        query_words = list(dict.fromkeys(self.words(query)))    # unique words, in order
        if not query_words:
            return []

        # Start with the notes of the rarest word: the smallest set to intersect.
        postings = sorted((self.index.get(w, {}) for w in query_words), key=len)
        matches = set(postings[0])
        for other in postings[1:]:
            matches &= set(other)                               # set intersection
            if not matches:
                return []

        scored = [(note_id, sum(p[note_id] for p in postings)) for note_id in matches]
        scored.sort(key=lambda item: (-item[1], item[0]))       # higher score first, then older note
        return scored

    def __len__(self):
        return len(self.index)                                  # number of different words


# =====================================================================
# DSA SELF-TEST   (run:  python algorithms.py)
# =====================================================================

if __name__ == "__main__":
    print("FLOWMIND DSA ENGINE TEST")
    print("=" * 40)

    tasks = [
        {"id": 1, "title": "Arrays", "priority": "Low", "hours": 3},
        {"id": 2, "title": "Linked Lists", "priority": "High", "hours": 2},
        {"id": 3, "title": "Git basics", "priority": "Medium", "hours": 1},
        {"id": 4, "title": "Stacks", "priority": "High", "hours": 2},
    ]

    deps = [
        {"before": 1, "after": 2},
        {"before": 2, "after": 4},
    ]

    print("\n1. Topological Sort (plain queue):")
    plain_order = topological_sort(tasks, deps)
    print(plain_order)
    assert plain_order == [1, 3, 2, 4]

    print("\n2. Smart Schedule (min-heap: deadline, then priority):")
    plan = smart_schedule(tasks, deps)
    print(plan["execution_order"], "| total hours:", plan["total_hours"])
    assert plan["execution_order"] == [3, 1, 2, 4]
    assert plan["total_hours"] == 8

    print("\n3. Deadlines win over priority:")
    with_deadlines = [
        {"id": 1, "title": "Essay", "priority": "Low", "due": "2026-12-08"},
        {"id": 2, "title": "Quiz prep", "priority": "High", "due": "2026-12-20"},
    ]
    order = smart_schedule(with_deadlines, [])["execution_order"]
    print(order, "(the Low priority essay is due first)")
    assert order == [1, 2]

    print("\n4. Critical Path (longest prerequisite chain):")
    critical = critical_path(tasks, deps)
    print(critical)
    assert critical == {"path": [1, 2, 4], "hours": 7.0}

    print("\n5. Cycle Detection (adding 4 -> 1 creates a loop):")
    try:
        smart_schedule(tasks, deps + [{"before": 4, "after": 1}])
    except CircularDependencyError as error:
        print("Caught:", error)
        print("Blocked topics:", error.blocked_task_ids)
        assert sorted(error.blocked_task_ids) == [1, 2, 4]
    else:
        raise AssertionError("The cycle was not detected")

    print("\n6. Linked List:")
    history = ActivityLinkedList()
    history.append({"action": "Created Topic 1"})
    history.append({"action": "Completed Topic 1"})
    print(history.to_list(), "| length:", len(history))
    assert len(history) == 2
    assert history.to_list()[0]["action"] == "Created Topic 1"

    print("\n7. Binary Search Tree:")
    tree = TaskBST()
    tree.build_balanced(sorted(tasks, key=lambda task: task["id"]))
    found, path = tree.search_with_path(4)
    print("Search ID 4:", found["title"], "| path:", path)
    print("Inorder IDs:", [t["id"] for t in tree.inorder()])
    print("Tree height:", tree.height())
    assert found["id"] == 4
    assert [t["id"] for t in tree.inorder()] == [1, 2, 3, 4]
    assert tree.search(99) is None

    print("\n8. Inverted Index (note search):")
    notes_index = InvertedIndex()
    notes_index.add(1, "Stacks: push and pop. A stack is LIFO. Recursion uses the call stack.")
    notes_index.add(2, "Scrum sprint planning and Jira boards")
    notes_index.add(3, "Queues are FIFO, stacks are LIFO")
    results = notes_index.search("stack LIFO")
    print("search 'stack LIFO':", results, "| words indexed:", len(notes_index))
    assert [note_id for note_id, _ in results] == [1]
    assert notes_index.search("stacks") == [(1, 1), (3, 1)]
    assert notes_index.search("the") == []

    print("\n9. Stack:")
    stack = ActionStack()
    stack.push("Added prerequisite 1 -> 2")
    stack.push("Added prerequisite 2 -> 4")
    undone = stack.pop()
    print("Undo:", undone, "| still on stack:", len(stack))
    assert undone == "Added prerequisite 2 -> 4"
    assert len(stack) == 1

    print("\nALL DSA SELF-TESTS PASSED!")
