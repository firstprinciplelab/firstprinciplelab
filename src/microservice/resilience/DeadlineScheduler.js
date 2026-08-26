'use strict';

/**
 * Process-wide deadline scheduler using one native timer for all active calls.
 * Cancellation is O(1); insertion/removal is O(log n). This avoids creating and
 * clearing one libuv timer per microservice operation while preserving precise
 * AbortSignal deadlines.
 */
export class DeadlineScheduler {
  constructor(options = {}) {
    this.heap = [];
    this.timer = null;
    this.sequence = 0;
    this.cancelled = 0;
    this.unref = options.unref === true;
    this.stats = { scheduled: 0, fired: 0, cancelled: 0, compactions: 0 };
  }

  schedule(at, callback) {
    const deadlineAt = Number(at);
    if (!Number.isFinite(deadlineAt)) throw new TypeError('Deadline timestamp must be finite.');
    if (typeof callback !== 'function') throw new TypeError('Deadline callback must be a function.');
    const entry = { id: ++this.sequence, at: deadlineAt, callback, cancelled: false };
    push(this.heap, entry);
    this.stats.scheduled++;
    if (this.heap[0] === entry) this.arm();
    let active = true;
    return () => {
      if (!active || entry.cancelled) return false;
      active = false;
      entry.cancelled = true;
      entry.callback = null;
      this.cancelled++;
      this.stats.cancelled++;
      if (this.heap[0] === entry) this.arm();
      if (this.cancelled > 1_024 && this.cancelled > this.heap.length / 2) this.compact();
      return true;
    };
  }

  arm() {
    clearTimeout(this.timer);
    this.timer = null;
    this.pruneCancelled();
    const next = this.heap[0];
    if (!next) return;
    const delay = Math.max(0, Math.min(2_147_483_647, next.at - Date.now()));
    this.timer = setTimeout(() => this.flush(), delay);
    if (this.unref) this.timer.unref?.();
  }

  flush(now = Date.now()) {
    this.timer = null;
    this.pruneCancelled();
    while (this.heap.length) {
      const next = this.heap[0];
      if (next.at > now) break;
      pop(this.heap);
      if (next.cancelled) { this.cancelled = Math.max(0, this.cancelled - 1); continue; }
      const callback = next.callback;
      next.callback = null;
      try { callback?.(); } catch { /* deadline callbacks must not crash scheduler */ }
      this.stats.fired++;
    }
    this.arm();
  }

  pruneCancelled() {
    while (this.heap[0]?.cancelled) {
      pop(this.heap);
      this.cancelled = Math.max(0, this.cancelled - 1);
    }
  }

  compact() {
    this.heap = this.heap.filter((entry) => !entry.cancelled);
    heapify(this.heap);
    this.cancelled = 0;
    this.stats.compactions++;
    this.arm();
  }

  snapshot() {
    return {
      active: this.heap.length - this.cancelled,
      queued: this.heap.length,
      nextAt: this.heap[0]?.at || null,
      stats: { ...this.stats },
    };
  }

  close() {
    clearTimeout(this.timer);
    this.timer = null;
    this.heap.length = 0;
    this.cancelled = 0;
  }
}

const GLOBAL_KEY = Symbol.for('rawnode.microservice.deadline.scheduler');
export function deadlineScheduler() {
  if (globalThis[GLOBAL_KEY] instanceof DeadlineScheduler) return globalThis[GLOBAL_KEY];
  const scheduler = new DeadlineScheduler();
  try { Object.defineProperty(globalThis, GLOBAL_KEY, { value: scheduler, configurable: false, enumerable: false, writable: false }); }
  catch {}
  return globalThis[GLOBAL_KEY] instanceof DeadlineScheduler ? globalThis[GLOBAL_KEY] : scheduler;
}

function compare(left, right) { return left.at - right.at || left.id - right.id; }
function push(heap, value) {
  heap.push(value);
  let index = heap.length - 1;
  while (index > 0) {
    const parent = (index - 1) >> 1;
    if (compare(heap[parent], value) <= 0) break;
    heap[index] = heap[parent];
    index = parent;
  }
  heap[index] = value;
}
function pop(heap) {
  if (!heap.length) return null;
  const root = heap[0];
  const last = heap.pop();
  if (!heap.length) return root;
  let index = 0;
  while (true) {
    const left = index * 2 + 1;
    const right = left + 1;
    if (left >= heap.length) break;
    let child = left;
    if (right < heap.length && compare(heap[right], heap[left]) < 0) child = right;
    if (compare(last, heap[child]) <= 0) break;
    heap[index] = heap[child];
    index = child;
  }
  heap[index] = last;
  return root;
}
function heapify(heap) {
  for (let index = (heap.length >> 1) - 1; index >= 0; index--) {
    let parent = index;
    const value = heap[parent];
    while (true) {
      const left = parent * 2 + 1;
      const right = left + 1;
      if (left >= heap.length) break;
      let child = left;
      if (right < heap.length && compare(heap[right], heap[left]) < 0) child = right;
      if (compare(value, heap[child]) <= 0) break;
      heap[parent] = heap[child];
      parent = child;
    }
    heap[parent] = value;
  }
}

export default DeadlineScheduler;
