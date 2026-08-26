'use strict';

export class FakeClock {
  constructor(value = Date.now()) {
    this.value = value instanceof Date ? value.getTime() : Number(value);
    if (!Number.isFinite(this.value)) this.value = Date.now();
    this._nextId = 1;
    this._timers = new Map();
    this._microtasks = [];
  }

  now() { return this.value; }
  date() { return new Date(this.value); }
  set(value) { this.value = value instanceof Date ? value.getTime() : Number(value); this._drainDue(); return this.value; }
  advance(milliseconds = 0) { this.value += Math.max(0, Number(milliseconds) || 0); this._drainDue(); return this.value; }
  rewind(milliseconds = 0) { this.value -= Math.max(0, Number(milliseconds) || 0); return this.value; }
  clone() { return new FakeClock(this.value); }
  snapshot() { return Object.freeze({ now: this.value, iso: new Date(this.value).toISOString(), timers: this._timers.size }); }

  setTimeout(callback, delay = 0, ...args) { return this._schedule(callback, delay, 0, args); }
  clearTimeout(handle) { this._timers.delete(Number(handle?.id ?? handle)); }
  setInterval(callback, delay = 0, ...args) { const interval = Math.max(1, Number(delay) || 1); return this._schedule(callback, interval, interval, args); }
  clearInterval(handle) { this.clearTimeout(handle); }
  queueMicrotask(callback) { if (typeof callback === 'function') this._microtasks.push(callback); }

  _schedule(callback, delay, interval, args) {
    if (typeof callback !== 'function') throw new TypeError('FakeClock timer callback must be a function.');
    const id = this._nextId++;
    const handle = { id, ref() { return this; }, unref() { return this; }, hasRef() { return false; } };
    this._timers.set(id, { id, due: this.value + Math.max(0, Number(delay) || 0), interval, callback, args, handle });
    return handle;
  }

  _drainDue(limit = 100_000) {
    let executed = 0;
    while (executed < limit) {
      while (this._microtasks.length && executed < limit) { const task = this._microtasks.shift(); task(); executed++; }
      let next = null;
      for (const timer of this._timers.values()) if (timer.due <= this.value && (!next || timer.due < next.due || (timer.due === next.due && timer.id < next.id))) next = timer;
      if (!next) break;
      if (next.interval > 0) next.due += next.interval; else this._timers.delete(next.id);
      next.callback(...next.args);
      executed++;
    }
    return executed;
  }

  async runAll(options = {}) {
    const limit = Math.max(1, Number(options.limit) || 100_000);
    let executed = 0;
    while ((this._timers.size || this._microtasks.length) && executed < limit) {
      let nextDue = Infinity;
      for (const timer of this._timers.values()) nextDue = Math.min(nextDue, timer.due);
      if (Number.isFinite(nextDue) && nextDue > this.value) this.value = nextDue;
      const count = this._drainDue(limit - executed);
      if (!count) break;
      executed += count;
      await Promise.resolve();
    }
    return executed;
  }
}

export default FakeClock;
