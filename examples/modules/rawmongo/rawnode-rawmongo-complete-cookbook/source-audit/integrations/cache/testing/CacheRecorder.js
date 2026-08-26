'use strict';

const DEFAULT_EVENTS = Object.freeze([
  'set', 'del', 'clear', 'expired', 'evicted', 'closed',
  'redis:ready', 'redis:reconnecting', 'cacheError', 'error',
]);

function safeValue(value) {
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  return value;
}

export class CacheRecorder {
  constructor(cache = null, options = {}) {
    this.limit = Math.max(1, Number(options.limit) || 10_000);
    this.redactKeys = options.redactKeys === true;
    this.events = Array.from(new Set(options.events || DEFAULT_EVENTS));
    this.records = [];
    this.listeners = new Map();
    this.cache = null;
    if (cache) this.attach(cache);
  }

  attach(cache) {
    this.detach();
    if (!cache || typeof cache.on !== 'function') throw new TypeError('CacheRecorder.attach() requires an EventEmitter-compatible cache.');
    this.cache = cache;
    for (const event of this.events) {
      const listener = (...args) => this.record(event, args);
      this.listeners.set(event, listener);
      cache.on(event, listener);
    }
    return this;
  }

  detach() {
    if (this.cache) for (const [event, listener] of this.listeners) this.cache.off?.(event, listener);
    this.listeners.clear();
    this.cache = null;
    return this;
  }

  record(event, args = []) {
    const values = Array.from(args || [], safeValue);
    if (this.redactKeys && values.length && typeof values[0] === 'string') values[0] = '[redacted]';
    const entry = Object.freeze({ event: String(event), at: Date.now(), args: values });
    this.records.push(entry);
    if (this.records.length > this.limit) this.records.splice(0, this.records.length - this.limit);
    return entry;
  }

  all() { return this.records.slice(); }
  ofType(event) { return this.records.filter((entry) => entry.event === event); }
  last(event = null) { const values = event == null ? this.records : this.ofType(event); return values[values.length - 1] || null; }
  count(event = null) { return event == null ? this.records.length : this.ofType(event).length; }
  clear() { const count = this.records.length; this.records.length = 0; return count; }

  waitFor(event, options = {}) {
    const existing = options.futureOnly === true ? null : this.last(event);
    if (existing) return Promise.resolve(existing);
    if (!this.cache) return Promise.reject(new Error('CacheRecorder is not attached.'));
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 1_000);
    return new Promise((resolve, reject) => {
      let timer;
      const handler = (...args) => {
        cleanup();
        const entry = this.last(event) || this.record(event, args);
        resolve(entry);
      };
      const cleanup = () => { if (timer) clearTimeout(timer); this.cache?.off?.(event, handler); };
      this.cache.on(event, handler);
      if (timeoutMs > 0) timer = setTimeout(() => { cleanup(); reject(new Error(`Timed out waiting for cache event [${event}].`)); }, timeoutMs);
      timer?.unref?.();
    });
  }

  snapshot() { return Object.freeze({ attached: !!this.cache, limit: this.limit, count: this.records.length, events: Object.fromEntries(this.events.map((event) => [event, this.count(event)])) }); }
  close() { this.detach(); }
}

export default CacheRecorder;
