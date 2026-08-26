'use strict';

class MinHeap {
  constructor() { this.items = []; }
  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      const current = items[parent];
      if (current.due < item.due || (current.due === item.due && current.sequence <= item.sequence)) break;
      items[index] = current;
      index = parent;
    }
    items[index] = item;
  }
  pop() {
    const items = this.items;
    if (!items.length) return null;
    const first = items[0];
    const last = items.pop();
    if (items.length) {
      let index = 0;
      while (true) {
        let child = index * 2 + 1;
        if (child >= items.length) break;
        if (child + 1 < items.length && compare(items[child + 1], items[child]) < 0) child++;
        if (compare(items[child], last) >= 0) break;
        items[index] = items[child];
        index = child;
      }
      items[index] = last;
    }
    return first;
  }
  peek() { return this.items[0] || null; }
  get size() { return this.items.length; }
}

function compare(left, right) { return left.due - right.due || left.sequence - right.sequence; }
function isPromiseLike(value) { return value && typeof value.then === 'function'; }

export class FakeClock {
  constructor({ now = Date.now(), maxCycles, maxLoops } = {}) {
    this.now = Number(now instanceof Date ? now.getTime() : now);
    this.maxCycles = Math.max(1, Number(maxCycles ?? maxLoops) || 100_000);
    this.sequence = 0;
    this.nextId = 1;
    this.heap = new MinHeap();
    this.records = new Map();
    this.installed = false;
    this.originals = null;
    this.performanceDescriptor = null;
  }

  install() {
    if (this.installed) return this;
    this.installed = true;
    const clock = this;
    const OriginalDate = globalThis.Date;
    this.originals = {
      Date: OriginalDate,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
      setImmediate: globalThis.setImmediate,
      clearImmediate: globalThis.clearImmediate,
    };

    class VirtualDate extends OriginalDate {
      constructor(...args) { super(...(args.length ? args : [clock.now])); }
      static now() { return clock.now; }
    }
    Object.setPrototypeOf(VirtualDate, OriginalDate);

    globalThis.Date = VirtualDate;
    globalThis.setTimeout = (callback, delay = 0, ...args) => this._schedule('timeout', callback, delay, args);
    globalThis.setInterval = (callback, delay = 0, ...args) => this._schedule('interval', callback, delay, args);
    globalThis.setImmediate = (callback, ...args) => this._schedule('immediate', callback, 0, args);
    globalThis.clearTimeout = (id) => this._clear(id);
    globalThis.clearInterval = (id) => this._clear(id);
    globalThis.clearImmediate = (id) => this._clear(id);

    if (globalThis.performance && typeof globalThis.performance.now === 'function') {
      try {
        this.performanceDescriptor = Object.getOwnPropertyDescriptor(globalThis.performance, 'now');
        Object.defineProperty(globalThis.performance, 'now', { configurable: true, value: () => clock.now });
      } catch { this.performanceDescriptor = null; }
    }
    return this;
  }

  setSystemTime(value) {
    const next = Number(value instanceof Date ? value.getTime() : value);
    if (!Number.isFinite(next)) throw new TypeError('FakeClock.setSystemTime() expects a finite timestamp or Date.');
    const delta = next - this.now;
    this.now = next;
    // Preserve each timer's remaining delay when the wall clock is moved.
    for (const record of this.records.values()) record.due += delta;
    this.heap.items.sort(compare);
    return this;
  }

  _schedule(type, callback, delay, args) {
    if (typeof callback !== 'function') throw new TypeError(`${type} callback must be a function.`);
    const id = this.nextId++;
    const interval = Math.max(0, Number(delay) || 0);
    const record = { id, type, callback, args, due: this.now + interval, interval, sequence: ++this.sequence, active: true };
    this.records.set(id, record);
    this.heap.push(record);
    return {
      id,
      ref() { return this; },
      unref() { return this; },
      hasRef() { return false; },
      [Symbol.toPrimitive]() { return id; },
    };
  }

  _clear(handle) {
    const id = typeof handle === 'object' ? handle?.id : Number(handle);
    const record = this.records.get(id);
    if (record) { record.active = false; this.records.delete(id); }
  }

  _nextDue(target) {
    while (this.heap.size) {
      const record = this.heap.peek();
      if (!record.active || this.records.get(record.id) !== record) {
        this.heap.pop();
        continue;
      }
      return record.due <= target ? this.heap.pop() : null;
    }
    return null;
  }

  _after(record) {
    if (record.type === 'interval' && record.active && this.records.get(record.id) === record) {
      // A zero interval advances by one virtual millisecond to guarantee progress.
      record.due = this.now + Math.max(1, record.interval);
      record.sequence = ++this.sequence;
      this.heap.push(record);
    }
  }

  tick(milliseconds = 0) {
    const target = this.now + Math.max(0, Number(milliseconds) || 0);
    let cycles = 0;
    let record;
    while ((record = this._nextDue(target))) {
      if (++cycles > this.maxCycles) throw this._cycleError();
      this.now = record.due;
      if (record.type !== 'interval') this.records.delete(record.id);
      const value = record.callback(...record.args);
      if (isPromiseLike(value)) {
        throw Object.assign(new Error('A fake timer callback returned a Promise. Use tickAsync() or runAllAsync().'), { code: 'RNT_FAKE_TIMER_ASYNC_CALLBACK' });
      }
      this._after(record);
    }
    this.now = target;
    return this.now;
  }

  async tickAsync(milliseconds = 0) {
    const target = this.now + Math.max(0, Number(milliseconds) || 0);
    let cycles = 0;
    let record;
    while ((record = this._nextDue(target))) {
      if (++cycles > this.maxCycles) throw this._cycleError();
      this.now = record.due;
      if (record.type !== 'interval') this.records.delete(record.id);
      await record.callback(...record.args);
      await Promise.resolve();
      this._after(record);
    }
    this.now = target;
    await Promise.resolve();
    return this.now;
  }

  runAll() {
    let cycles = 0;
    while (this.heap.size) {
      if (++cycles > this.maxCycles) throw this._cycleError();
      const next = this.heap.peek();
      if (!next) break;
      this.tick(Math.max(0, next.due - this.now));
    }
    return this.now;
  }

  async runAllAsync() {
    let cycles = 0;
    while (this.heap.size) {
      if (++cycles > this.maxCycles) throw this._cycleError();
      const next = this.heap.peek();
      if (!next) break;
      await this.tickAsync(Math.max(0, next.due - this.now));
    }
    return this.now;
  }

  runOnlyPending() {
    const pending = Array.from(this.records.values()).sort(compare);
    for (const record of pending) if (record.active) this.tick(Math.max(0, record.due - this.now));
    return this.now;
  }

  async runOnlyPendingAsync() {
    const pending = Array.from(this.records.values()).sort(compare);
    for (const record of pending) if (record.active) await this.tickAsync(Math.max(0, record.due - this.now));
    return this.now;
  }

  clearAllTimers() {
    for (const record of this.records.values()) record.active = false;
    this.records.clear();
    this.heap = new MinHeap();
  }

  countTimers() { return this.records.size; }
  _cycleError() { return Object.assign(new Error('Fake timer cycle limit exceeded.'), { code: 'RNT_FAKE_TIMER_CYCLE_LIMIT' }); }

  restore() {
    if (!this.installed) return false;
    this.installed = false;
    for (const [key, value] of Object.entries(this.originals)) globalThis[key] = value;
    if (this.performanceDescriptor) {
      try { Object.defineProperty(globalThis.performance, 'now', this.performanceDescriptor); } catch {}
    }
    this.clearAllTimers();
    return true;
  }
}
