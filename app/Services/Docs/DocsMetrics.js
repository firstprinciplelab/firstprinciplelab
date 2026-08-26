'use strict';

export class DocsMetrics {
  constructor(options = {}) {
    this.prefix = options.prefix || 'rawnode_docs';
    this.startedAt = Date.now();
    this.counters = new Map();
    this.timings = new Map();
    this.lastError = null;
  }

  increment(name, value = 1) {
    const key = safeName(name);
    this.counters.set(key, (this.counters.get(key) || 0) + Number(value || 0));
  }

  observe(name, milliseconds) {
    const key = safeName(name);
    const current = this.timings.get(key) || { count: 0, total: 0, max: 0 };
    const value = Math.max(0, Number(milliseconds || 0));
    current.count++;
    current.total += value;
    current.max = Math.max(current.max, value);
    this.timings.set(key, current);
  }

  error(error) {
    this.increment('errors_total');
    this.lastError = { code: error?.code || 'DOCS_ERROR', message: String(error?.message || error).slice(0, 500), at: Date.now() };
  }

  snapshot() {
    return {
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.fromEntries(this.counters),
      timings: Object.fromEntries(Array.from(this.timings, ([key, value]) => [key, { ...value, average: value.count ? value.total / value.count : 0 }])),
      lastError: this.lastError,
    };
  }
}

function safeName(value) {
  return String(value || 'unknown').toLowerCase().replace(/[^a-z0-9_:.-]+/g, '_').slice(0, 120);
}

export default DocsMetrics;
