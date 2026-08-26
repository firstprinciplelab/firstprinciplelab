'use strict';

import { formatPrometheus } from './PrometheusFormatter.js';

function normalizeMetricName(value) {
  return String(value || 'unknown').replace(/[^a-zA-Z0-9_:]/g, '_');
}

function cloneRecord(value) {
  return Object.fromEntries(Object.entries(value || {}).map(([key, entry]) => [key, Number(entry) || 0]));
}

export class ColorsMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = normalizeMetricName(options.prefix || 'rawnode_colors');
    this.createdAt = Date.now();

    this.colors_apply_total = 0;
    this.colors_degrade_total = Object.create(null);
    this.colors_strip_bytes_total = 0;
    this.colors_visible_length_total = 0;
    this.colors_link_total = { enabled: 0, disabled: 0 };
    this.colors_errors_total = Object.create(null);

    this.counters = Object.create(null);
    this.gauges = Object.create(null);
    this.histograms = Object.create(null);
  }

  get legacy() { return this; }

  increment(name, value = 1, labels = null) {
    if (!this.enabled) return 0;
    const key = this._key(name, labels);
    this.counters[key] = (this.counters[key] || 0) + (Number(value) || 0);
    return this.counters[key];
  }

  inc(name, labels = null, value = 1) { return this.increment(name, value, labels); }

  gauge(name, value, labels = null) {
    if (!this.enabled) return 0;
    const key = this._key(name, labels);
    this.gauges[key] = Number(value) || 0;
    return this.gauges[key];
  }

  addGauge(name, delta = 1, labels = null) {
    if (!this.enabled) return 0;
    const key = this._key(name, labels);
    this.gauges[key] = (this.gauges[key] || 0) + (Number(delta) || 0);
    return this.gauges[key];
  }

  observe(name, value, labels = null) {
    if (!this.enabled) return null;
    const key = this._key(name, labels);
    const n = Number(value) || 0;
    const rec = this.histograms[key] || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    rec.count++;
    rec.sum += n;
    if (n < rec.min) rec.min = n;
    if (n > rec.max) rec.max = n;
    this.histograms[key] = rec;
    return rec;
  }

  timer(name, labels = null) {
    const started = performance.now();
    let stopped = false;
    return () => {
      if (stopped) return 0;
      stopped = true;
      const elapsed = performance.now() - started;
      this.observe(name, elapsed, labels);
      return elapsed;
    };
  }

  recordApply(level, bytes = 0) {
    this.colors_apply_total++;
    this.increment('style_apply_total', 1, { level });
    if (bytes > 0) this.increment('rendered_bytes_total', bytes);
  }

  recordDegrade(from, to) {
    const key = `${from}->${to}`;
    this.colors_degrade_total[key] = (this.colors_degrade_total[key] || 0) + 1;
    this.increment('color_degrade_total', 1, { from, to });
  }

  recordStrip(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    this.colors_strip_bytes_total += n;
    this.increment('strip_bytes_total', n);
  }

  recordVisibleLength(columns) {
    const n = Math.max(0, Number(columns) || 0);
    this.colors_visible_length_total += n;
    this.increment('visible_columns_total', n);
  }

  recordLink(enabled) {
    const key = enabled ? 'enabled' : 'disabled';
    this.colors_link_total[key]++;
    this.increment('hyperlink_total', 1, { state: key });
  }

  recordError(error, where = 'unknown') {
    const code = normalizeMetricName(
      typeof error === 'string' ? error : (error?.code || error?.name || 'Error')
    );
    this.colors_errors_total[code] = (this.colors_errors_total[code] || 0) + 1;
    this.increment('errors_total', 1, { code, where });
  }

  snapshot() {
    const histograms = Object.fromEntries(Object.entries(this.histograms).map(([key, rec]) => [key, {
      count: rec.count,
      sum: rec.sum,
      min: Number.isFinite(rec.min) ? rec.min : 0,
      max: Number.isFinite(rec.max) ? rec.max : 0,
      avg: rec.count ? rec.sum / rec.count : 0,
    }]));
    return {
      colors_apply_total: this.colors_apply_total,
      colors_degrade_total: cloneRecord(this.colors_degrade_total),
      colors_strip_bytes_total: this.colors_strip_bytes_total,
      colors_visible_length_total: this.colors_visible_length_total,
      colors_link_total: { ...this.colors_link_total },
      colors_errors_total: cloneRecord(this.colors_errors_total),
      counters: cloneRecord(this.counters),
      gauges: cloneRecord(this.gauges),
      histograms,
      uptime_ms: Date.now() - this.createdAt,
    };
  }

  reset() {
    this.colors_apply_total = 0;
    this.colors_degrade_total = Object.create(null);
    this.colors_strip_bytes_total = 0;
    this.colors_visible_length_total = 0;
    this.colors_link_total = { enabled: 0, disabled: 0 };
    this.colors_errors_total = Object.create(null);
    this.counters = Object.create(null);
    this.gauges = Object.create(null);
    this.histograms = Object.create(null);
    this.createdAt = Date.now();
  }

  toPrometheus(options = {}) {
    const snapshot = this.snapshot();
    const counters = {
      apply_total: snapshot.colors_apply_total,
      strip_bytes_total: snapshot.colors_strip_bytes_total,
      visible_columns_total: snapshot.colors_visible_length_total,
      links_enabled_total: snapshot.colors_link_total.enabled,
      links_disabled_total: snapshot.colors_link_total.disabled,
      ...snapshot.counters,
    };

    for (const [transition, value] of Object.entries(snapshot.colors_degrade_total)) {
      const separator = transition.indexOf('->');
      const from = separator === -1 ? transition : transition.slice(0, separator);
      const to = separator === -1 ? 'unknown' : transition.slice(separator + 2);
      counters[this._key('degrade_total', { from, to })] = value;
    }

    for (const [code, value] of Object.entries(snapshot.colors_errors_total)) {
      counters[this._key('errors_total', { code })] = value;
    }

    return formatPrometheus({
      ...snapshot,
      counters,
    }, { prefix: options.prefix || this.prefix });
  }

  prometheus(options = {}) { return this.toPrometheus(options); }

  _key(name, labels) {
    const base = normalizeMetricName(name);
    if (!labels || typeof labels !== 'object') return base;
    const suffix = Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${normalizeMetricName(key)}=${encodeURIComponent(String(value))}`)
      .join(',');
    return suffix ? `${base}{${suffix}}` : base;
  }
}

export default ColorsMetrics;
