/**
 * DSA: STACK (LIFO = Last In, First Out)
 * ======================================
 * Used by the Undo button on the Workflow page.
 *
 * Before every change to the task connections, the page PUSHES a copy of
 * the current connections onto this stack. Undo POPS the most recent copy
 * and puts it back. The last saved state comes out first, so pressing Undo
 * several times walks back through your changes in reverse order.
 *
 *     push(A), push(B), push(C)          pop() -> C, then pop() -> B
 *
 *     top -> [C] -> [B] -> [A] -> null
 *
 * The stack is built from linked nodes (no JavaScript array), the same design
 * as ActionStack in backend/algorithms.py. push, pop and peek are all O(1).
 */

class StackNode<T> {
  value: T;
  next: StackNode<T> | null; // the node underneath this one

  constructor(value: T, next: StackNode<T> | null = null) {
    this.value = value;
    this.next = next;
  }
}

export class CustomStack<T> {
  private top: StackNode<T> | null = null;
  private count = 0;

  /** Put a value on top. The new node points to the old top. O(1) */
  push(value: T): void {
    this.top = new StackNode(value, this.top);
    this.count++;
  }

  /** Remove and return the top value, or null when the stack is empty. O(1) */
  pop(): T | null {
    if (this.top === null) return null;

    const value = this.top.value;
    this.top = this.top.next; // the node underneath becomes the new top
    this.count--;
    return value;
  }

  /** Look at the top value without removing it. O(1) */
  peek(): T | null {
    return this.top === null ? null : this.top.value;
  }

  size(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.top === null;
  }

  clear(): void {
    this.top = null;
    this.count = 0;
  }
}
