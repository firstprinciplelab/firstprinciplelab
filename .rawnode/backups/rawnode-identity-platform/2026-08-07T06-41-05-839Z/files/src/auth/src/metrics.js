'use strict';

export class AuthMetrics {
  constructor({ prefix = 'rawnode_auth', enabled = true } = {}) {
    this.prefix = prefix;
    this.enabled = enabled !== false;
    this.counters = new Map();
    this.timings = new Map();
    this.lastError = null;
    this.startedAt = Date.now();
  }

  inc(name, labels = {}, value = 1) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + value);
  }

  observe(name, ms, labels = {}) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    const rec = this.timings.get(key) || { count: 0, totalMs: 0, maxMs: 0, minMs: Infinity };
    const n = Number(ms) || 0;
    rec.count++;
    rec.totalMs += n;
    rec.maxMs = Math.max(rec.maxMs, n);
    rec.minMs = Math.min(rec.minMs, n);
    this.timings.set(key, rec);
  }

  error(err, labels = {}) {
    this.lastError = { message: err?.message || String(err), code: err?.code || null, at: Date.now() };
    this.inc('errors_total', { ...labels, code: err?.code || 'error' });
  }

  async time(name, labels, fn) {
    const start = performance?.now?.() ?? Date.now();
    try {
      return await fn();
    } catch (err) {
      this.error(err, labels);
      throw err;
    } finally {
      this.observe(name, (performance?.now?.() ?? Date.now()) - start, labels);
    }
  }

  snapshot() {
    return {
      prefix: this.prefix,
      enabled: this.enabled,
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.fromEntries(this.counters),
      timings: Object.fromEntries(this.timings),
      lastError: this.lastError,
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      lines.push(`${this.prefix}_${key} ${value}`);
    }
    for (const [key, rec] of this.timings) {
      lines.push(`${this.prefix}_${key}_count ${rec.count}`);
      lines.push(`${this.prefix}_${key}_sum ${rec.totalMs}`);
      lines.push(`${this.prefix}_${key}_max ${rec.maxMs}`);
      lines.push(`${this.prefix}_${key}_min ${Number.isFinite(rec.minMs) ? rec.minMs : 0}`);
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  _key(name, labels = {}) {
    const safe = String(name).replace(/[^a-zA-Z0-9_:]/g, '_');
    const pairs = Object.entries(labels || {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${String(k).replace(/[^a-zA-Z0-9_]/g, '_')}=${String(v).replace(/[^a-zA-Z0-9_.:-]/g, '_')}`)
      .sort();
    return pairs.length ? `${safe}{${pairs.join(',')}}` : safe;
  }
}
