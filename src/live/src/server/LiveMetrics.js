// src/rawnode-live/src/server/LiveMetrics.js
'use strict';

function nowMs() {
  try { return performance.now(); } catch { return Date.now(); }
}

export class LiveMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_live';
    this.historyLimit = Number.isFinite(Number(options.historyLimit)) ? Math.max(0, Number(options.historyLimit)) : 512;
    this.counters = new Map();
    this.histograms = new Map();
    this.gauges = new Map();
    this.history = [];
    this.createdAt = Date.now();
  }

  start() { return nowMs(); }

  inc(name, amount = 1, labels = null) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + amount);
  }

  set(name, value, labels = null) {
    if (!this.enabled) return;
    this.gauges.set(this._key(name, labels), Number(value) || 0);
  }

  observe(name, value, labels = null) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    const n = Number(value) || 0;
    const rec = this.histograms.get(key) || { count: 0, total: 0, min: Infinity, max: 0 };
    rec.count++;
    rec.total += n;
    rec.min = Math.min(rec.min, n);
    rec.max = Math.max(rec.max, n);
    this.histograms.set(key, rec);
  }

  event(name, data = {}) {
    if (!this.enabled || this.historyLimit <= 0) return;
    this.history.push({ t: Date.now(), name, data });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  time(name, started, labels = null) {
    this.observe(name, Math.max(0, nowMs() - started), labels);
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      uptimeMs: Date.now() - this.createdAt,
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: Object.fromEntries([...this.histograms].map(([k, v]) => [k, { ...v, avg: v.count ? v.total / v.count : 0 }])),
      history: this.history.slice(-this.historyLimit),
    };
  }

  prometheus(prefix = this.prefix) {
    const lines = [];
    const sanitize = (s) => String(s).replace(/[^A-Za-z0-9_:]/g, '_');

    for (const [key, value] of this.counters) lines.push(`${sanitize(prefix + '_' + key)} ${Number(value) || 0}`);
    for (const [key, value] of this.gauges) lines.push(`${sanitize(prefix + '_' + key)} ${Number(value) || 0}`);
    for (const [key, rec] of this.histograms) {
      const base = sanitize(prefix + '_' + key);
      lines.push(`${base}_count ${rec.count}`);
      lines.push(`${base}_sum ${rec.total}`);
      lines.push(`${base}_min ${rec.min === Infinity ? 0 : rec.min}`);
      lines.push(`${base}_max ${rec.max}`);
    }

    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  _key(name, labels) {
    if (!labels || typeof labels !== 'object') return String(name);
    const suffix = Object.keys(labels).sort().map((k) => `${k}_${labels[k]}`).join('_');
    return suffix ? `${name}_${suffix}` : String(name);
  }
}
