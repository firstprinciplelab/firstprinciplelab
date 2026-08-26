
'use strict';

import { boundedPush, safeClone } from '../support/utilities.mjs';

function labelsKey(labels = {}) {
  const entries = Object.entries(labels).filter(([, value]) => value != null).sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([key, value]) => `${key}=${String(value)}`).join(',');
}
function metricKey(name, labels) { const key = labelsKey(labels); return key ? `${name}{${key}}` : name; }
function parseMetricKey(key) {
  const index = key.indexOf('{');
  if (index < 0) return { name: key, labels: {} };
  const name = key.slice(0, index);
  const labels = {};
  const body = key.slice(index + 1, -1);
  for (const pair of body.split(',')) {
    const at = pair.indexOf('=');
    if (at > 0) labels[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return { name, labels };
}
function promLabels(labels) {
  const entries = Object.entries(labels || {});
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${key}="${String(value).replace(/[\\"\n]/g, (c) => ({ '\\': '\\\\', '"': '\\"', '\n': '\\n' }[c]))}"`).join(',')}}`;
}

export class PhoneMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_phone';
    this.historyLimit = Math.max(0, Number(options.historyLimit ?? 256));
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.history = [];
    this.startedAt = Date.now();
    this.legacy = { totalSends: 0, totalSuccesses: 0, totalFailures: 0, totalResponseTime: 0, totalAttempts: 0 };
  }

  increment(name, amount = 1, labels = {}) {
    if (!this.enabled) return 0;
    const key = metricKey(name, labels);
    const next = (this.counters.get(key) || 0) + Number(amount || 0);
    this.counters.set(key, next);
    return next;
  }

  gauge(name, value, labels = {}) {
    if (!this.enabled) return Number(value || 0);
    this.gauges.set(metricKey(name, labels), Number(value || 0));
    return Number(value || 0);
  }

  observe(name, value, labels = {}) {
    if (!this.enabled) return;
    const number = Number(value);
    if (!Number.isFinite(number)) return;
    const key = metricKey(name, labels);
    const record = this.histograms.get(key) || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    record.count += 1;
    record.sum += number;
    record.min = Math.min(record.min, number);
    record.max = Math.max(record.max, number);
    this.histograms.set(key, record);
  }

  event(type, data = {}) {
    if (!this.historyLimit) return;
    boundedPush(this.history, { type, at: Date.now(), ...safeClone(data) }, this.historyLimit);
  }

  recordLogicalSend() { this.legacy.totalSends += 1; this.increment('send_requests_total'); }
  recordAttempt(provider) { this.legacy.totalAttempts += 1; this.increment('provider_attempts_total', 1, { provider }); }
  recordSuccess(durationMs, provider) {
    this.legacy.totalSuccesses += 1;
    this.legacy.totalResponseTime += Number(durationMs || 0);
    this.increment('send_success_total', 1, { provider });
    this.observe('send_duration_ms', durationMs, { provider });
  }
  recordFailure(durationMs, provider = 'all') {
    this.legacy.totalFailures += 1;
    this.legacy.totalResponseTime += Number(durationMs || 0);
    this.increment('send_failures_total', 1, { provider });
    this.observe('send_failure_duration_ms', durationMs, { provider });
  }
  getAverageResponseTime() {
    const completed = this.legacy.totalSuccesses + this.legacy.totalFailures;
    return completed > 0 ? this.legacy.totalResponseTime / completed : 0;
  }
  getMetrics() { return { ...this.legacy, averageResponseTime: this.getAverageResponseTime() }; }

  snapshot() {
    return {
      enabled: this.enabled,
      uptimeMs: Date.now() - this.startedAt,
      legacy: this.getMetrics(),
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: Object.fromEntries(Array.from(this.histograms, ([key, value]) => [key, { ...value, average: value.count ? value.sum / value.count : 0 }])),
      history: safeClone(this.history),
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      const parsed = parseMetricKey(key);
      lines.push(`${this.prefix}_${parsed.name}${promLabels(parsed.labels)} ${value}`);
    }
    for (const [key, value] of this.gauges) {
      const parsed = parseMetricKey(key);
      lines.push(`${this.prefix}_${parsed.name}${promLabels(parsed.labels)} ${value}`);
    }
    for (const [key, value] of this.histograms) {
      const parsed = parseMetricKey(key);
      const labels = promLabels(parsed.labels);
      lines.push(`${this.prefix}_${parsed.name}_count${labels} ${value.count}`);
      lines.push(`${this.prefix}_${parsed.name}_sum${labels} ${value.sum}`);
      lines.push(`${this.prefix}_${parsed.name}_min${labels} ${Number.isFinite(value.min) ? value.min : 0}`);
      lines.push(`${this.prefix}_${parsed.name}_max${labels} ${Number.isFinite(value.max) ? value.max : 0}`);
    }
    return `${lines.join('\n')}\n`;
  }
}

export default PhoneMetrics;
