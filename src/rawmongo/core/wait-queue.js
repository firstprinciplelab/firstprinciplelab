'use strict';

/** O(1) FIFO wait queue with O(1) removal by waiter identity. */
export class WaitQueue {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems) || 100_000);
    this.length = 0;
    this.head = null;
    this.tail = null;
    this.nodes = new Map();
    this.rejected = 0;
  }

  enqueue(waiter) {
    if (this.length >= this.maxItems) { this.rejected++; return false; }
    if (this.nodes.has(waiter)) return true;
    const node = { value: waiter, previous: this.tail, next: null };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.nodes.set(waiter, node);
    this.length++;
    return true;
  }

  prepend(waiter) {
    if (this.length >= this.maxItems) { this.rejected++; return false; }
    if (this.nodes.has(waiter)) return true;
    const node = { value: waiter, previous: null, next: this.head };
    if (this.head) this.head.previous = node;
    else this.tail = node;
    this.head = node;
    this.nodes.set(waiter, node);
    this.length++;
    return true;
  }

  dequeue() {
    const node = this.head;
    if (!node) return null;
    this._removeNode(node);
    return node.value;
  }

  remove(waiter) {
    const node = this.nodes.get(waiter);
    if (!node) return false;
    this._removeNode(node);
    return true;
  }

  _removeNode(node) {
    if (node.previous) node.previous.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.previous = node.previous;
    else this.tail = node.previous;
    this.nodes.delete(node.value);
    node.previous = null;
    node.next = null;
    this.length--;
  }

  drain() {
    const output = [];
    let value;
    while ((value = this.dequeue()) !== null) output.push(value);
    return output;
  }

  count(predicate = null) {
    if (!predicate) return this.length;
    let total = 0;
    for (const value of this.values()) if (predicate(value)) total++;
    return total;
  }

  *values() { for (let node = this.head; node; node = node.next) yield node.value; }
  [Symbol.iterator]() { return this.values(); }
  snapshot() { return Object.freeze({ length: this.length, maxItems: this.maxItems, rejected: this.rejected }); }
}

export default WaitQueue;
