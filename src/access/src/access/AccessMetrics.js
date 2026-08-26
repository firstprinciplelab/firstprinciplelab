'use strict';

export class AccessMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_access';
    this.historyLimit = Number(options.historyLimit || 512);
    this.counters = new Map();
    this.timings = new Map();
    this.history = [];
  }

  inc(name, labels = {}, by = 1) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + by);
  }

  timing(name, ms, labels = {}) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    const rec = this.timings.get(key) || { count: 0, total: 0, max: 0 };
    rec.count++;
    rec.total += ms;
    rec.max = Math.max(rec.max, ms);
    this.timings.set(key, rec);
    this.history.push({ name, ms, labels, at: Date.now() });
    if (this.history.length > this.historyLimit) this.history.shift();
  }

  decision(decision) {
    this.inc('checks_total', { guard: decision?.context?.guard || 'unknown' });
    this.inc(decision?.allowed ? 'allowed_total' : 'denied_total', { reason: decision?.reason || 'unknown' });
  }

  cache(hit) {
    this.inc(hit ? 'cache_hits_total' : 'cache_misses_total');
  }

  snapshot() {
    return {
      counters: Object.fromEntries(this.counters),
      timings: Object.fromEntries(this.timings),
      history: this.history.slice(),
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      lines.push(`${this.prefix}_${key} ${value}`);
    }
    for (const [key, rec] of this.timings) {
      lines.push(`${this.prefix}_${key}_count ${rec.count}`);
      lines.push(`${this.prefix}_${key}_sum ${rec.total}`);
      lines.push(`${this.prefix}_${key}_max ${rec.max}`);
    }
    return lines.join('\n') + '\n';
  }

  _key(name, labels = {}) {
    const label = Object.entries(labels || {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k}_${String(v).replace(/[^a-zA-Z0-9_]/g, '_')}`).join('__');
    return label ? `${name}__${label}` : name;
  }
}

export default AccessMetrics;
