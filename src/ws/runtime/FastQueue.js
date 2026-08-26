'use strict';

/**
 * Allocation-conscious FIFO queue.
 *
 * Array#shift() turns long-lived queues into repeated O(n) copies. FastQueue
 * keeps a moving head and compacts only after a large consumed prefix exists.
 */
export class FastQueue {
  constructor(iterable = null, options = {}) {
    this._items = [];
    this._head = 0;
    this._compactAt = Math.max(64, Number(options.compactAt) || 2048);

    if (iterable && typeof iterable[Symbol.iterator] === 'function') {
      for (const item of iterable) this._items.push(item);
    }
  }

  get length() {
    return this._items.length - this._head;
  }

  get empty() {
    return this.length === 0;
  }

  push(value) {
    this._items.push(value);
    return this.length;
  }

  unshift(value) {
    if (this._head > 0) {
      this._items[--this._head] = value;
      return this.length;
    }

    this._items.unshift(value);
    return this.length;
  }

  peek() {
    return this.length > 0 ? this._items[this._head] : undefined;
  }

  at(index) {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= this.length) return undefined;
    return this._items[this._head + i];
  }

  shift() {
    if (this._head >= this._items.length) return undefined;

    const value = this._items[this._head];
    this._items[this._head] = undefined;
    this._head++;

    if (this._head >= this._items.length) {
      this.clear();
    } else if (
      this._head >= this._compactAt &&
      this._head * 2 >= this._items.length
    ) {
      this._items = this._items.slice(this._head);
      this._head = 0;
    }

    return value;
  }

  clear() {
    this._items.length = 0;
    this._head = 0;
  }

  toArray() {
    return this._items.slice(this._head);
  }

  drain(limit = Infinity) {
    const max = Number.isFinite(Number(limit))
      ? Math.max(0, Math.trunc(Number(limit)))
      : Infinity;

    const out = [];
    while (out.length < max && this.length > 0) out.push(this.shift());
    return out;
  }

  *[Symbol.iterator]() {
    for (let i = this._head; i < this._items.length; i++) {
      yield this._items[i];
    }
  }
}

export default FastQueue;
