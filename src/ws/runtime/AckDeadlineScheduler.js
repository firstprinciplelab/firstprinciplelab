'use strict';

function now() {
  return Date.now();
}

function maybeUnref(timer) {
  try { timer?.unref?.(); } catch {}
  return timer;
}

/**
 * One-timer ACK deadline scheduler.
 *
 * A connection with thousands of outstanding ACKs no longer creates thousands
 * of active timers. Entries use a binary min-heap with lazy cancellation.
 */
export class AckDeadlineScheduler {
  constructor(options = {}) {
    this.clock = typeof options.clock === 'function' ? options.clock : now;
    this.autoUnref = options.autoUnref !== false;
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 65_536);
    this._heap = [];
    this._entries = new Map();
    this._timer = null;
    this._sequence = 0;
    this._closed = false;
  }

  get size() {
    return this._entries.size;
  }

  schedule(key, delayMs, callback, meta = null) {
    if (this._closed) return false;
    if (typeof callback !== 'function') throw new TypeError('AckDeadlineScheduler.schedule callback must be a function');
    if (this._entries.size >= this.maxEntries && !this._entries.has(key)) return false;

    this.cancel(key);

    const delay = Math.max(1, Number(delayMs) || 1);
    const entry = {
      key,
      dueAt: this.clock() + delay,
      callback,
      meta,
      sequence: ++this._sequence,
      cancelled: false
    };

    this._entries.set(key, entry);
    this._push(entry);
    this._arm();
    return true;
  }

  cancel(key) {
    const entry = this._entries.get(key);
    if (!entry) return false;
    entry.cancelled = true;
    this._entries.delete(key);
    this._arm();
    return true;
  }

  has(key) {
    return this._entries.has(key);
  }

  deadline(key) {
    return this._entries.get(key)?.dueAt ?? null;
  }

  clear() {
    for (const entry of this._entries.values()) entry.cancelled = true;
    this._entries.clear();
    this._heap.length = 0;
    this._clearTimer();
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    this.clear();
  }

  snapshot() {
    const top = this._peekValid();
    return {
      closed: this._closed,
      size: this._entries.size,
      heapSize: this._heap.length,
      nextDeadlineAt: top?.dueAt ?? null,
      nextDeadlineInMs: top ? Math.max(0, top.dueAt - this.clock()) : null,
      maxEntries: this.maxEntries
    };
  }

  _arm() {
    this._clearTimer();
    if (this._closed) return;

    const next = this._peekValid();
    if (!next) return;

    const delay = Math.max(0, next.dueAt - this.clock());
    this._timer = setTimeout(() => this._expire(), delay);
    if (this.autoUnref) maybeUnref(this._timer);
  }

  _expire() {
    this._timer = null;
    const ts = this.clock();

    while (true) {
      const entry = this._peekValid();
      if (!entry || entry.dueAt > ts) break;

      this._pop();
      if (entry.cancelled || this._entries.get(entry.key) !== entry) continue;

      this._entries.delete(entry.key);
      try {
        entry.callback(entry.key, entry.meta, entry.dueAt);
      } catch {
        // Deadline callbacks must never destabilize the scheduler.
      }
    }

    this._arm();
  }

  _peekValid() {
    while (this._heap.length > 0) {
      const top = this._heap[0];
      if (!top.cancelled && this._entries.get(top.key) === top) return top;
      this._pop();
    }
    return null;
  }

  _push(entry) {
    const heap = this._heap;
    let i = heap.length;
    heap.push(entry);

    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this._compare(heap[parent], entry) <= 0) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = entry;
  }

  _pop() {
    const heap = this._heap;
    if (heap.length === 0) return null;

    const root = heap[0];
    const last = heap.pop();
    if (heap.length === 0) return root;

    let i = 0;
    while (true) {
      const left = i * 2 + 1;
      if (left >= heap.length) break;
      const right = left + 1;
      let child = left;
      if (right < heap.length && this._compare(heap[right], heap[left]) < 0) child = right;
      if (this._compare(last, heap[child]) <= 0) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return root;
  }

  _compare(a, b) {
    if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
    return a.sequence - b.sequence;
  }

  _clearTimer() {
    if (!this._timer) return;
    clearTimeout(this._timer);
    this._timer = null;
  }
}

export default AckDeadlineScheduler;
