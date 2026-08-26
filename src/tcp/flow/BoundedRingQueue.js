'use strict';

export class BoundedRingQueue {
  constructor(capacity = 1024) {
    this.capacity = Math.max(1, Math.trunc(Number(capacity) || 1024));
    this._items = new Array(this.capacity);
    this._head = 0;
    this._tail = 0;
    this._size = 0;
  }
  get size() { return this._size; }
  get empty() { return this._size === 0; }
  get full() { return this._size >= this.capacity; }
  push(value) {
    if (this.full) return false;
    this._items[this._tail] = value;
    this._tail = (this._tail + 1) % this.capacity;
    this._size++;
    return true;
  }
  shift() {
    if (this._size === 0) return undefined;
    const value = this._items[this._head];
    this._items[this._head] = undefined;
    this._head = (this._head + 1) % this.capacity;
    this._size--;
    return value;
  }
  peek() { return this._size === 0 ? undefined : this._items[this._head]; }
  removeWhere(predicate, visitor = null) {
    if (typeof predicate !== 'function' || this._size === 0) return 0;
    const count = this._size;
    let removed = 0;
    for (let index = 0; index < count; index++) {
      const value = this.shift();
      if (predicate(value, index)) {
        removed++;
        visitor?.(value);
      } else {
        this.push(value);
      }
    }
    return removed;
  }
  clear(visitor = null) {
    while (this._size) {
      const value = this.shift();
      if (visitor) visitor(value);
    }
  }
  toArray() { return Array.from(this); }
  *[Symbol.iterator]() {
    for (let i = 0; i < this._size; i++) yield this._items[(this._head + i) % this.capacity];
  }
}
export default BoundedRingQueue;
