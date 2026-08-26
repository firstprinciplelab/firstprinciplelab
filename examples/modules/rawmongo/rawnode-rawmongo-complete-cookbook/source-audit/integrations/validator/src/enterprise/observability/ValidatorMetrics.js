'use strict';

function normalizeMetricName(value) {
  const name = String(value || '').replace(/[^A-Za-z0-9_:]/g, '_');
  return /^[A-Za-z_:]/.test(name) ? name : `_${name}`;
}

function normalizeLabelName(value) {
  const name = String(value || '').replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(name) ? name : `_${name}`;
}

function labelEntries(labels = {}) {
  return Object.keys(labels).sort().map((key) => [String(key), String(labels[key])]);
}

function labelKey(labels = {}) {
  return JSON.stringify(labelEntries(labels));
}

function parseKey(key) {
  const separator = key.indexOf('|');
  const name = separator === -1 ? key : key.slice(0, separator);
  const raw = separator === -1 ? '[]' : key.slice(separator + 1);
  try { return { name, labels: JSON.parse(raw) }; }
  catch { return { name, labels: [] }; }
}

function escapeLabelValue(value) {
  return String(value).replace(/[\\"\n]/g, (character) => ({ '\\': '\\\\', '"': '\\"', '\n': '\\n' })[character]);
}

function formatLabels(entries = []) {
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${normalizeLabelName(key)}="${escapeLabelValue(value)}"`).join(',')}}`;
}

class ValidatorMetrics {
  constructor(options = {}) {
    this.prefix = normalizeMetricName(options.prefix || 'rawnode_validator');
    this.enabled = options.enabled !== false;
    this.historyLimit = Math.max(0, Number(options.historyLimit || 256));
    this.counters = new Map();
    this.histograms = new Map();
    this.history = [];
  }

  increment(name, labels = {}, amount = 1) {
    if (!this.enabled) return;
    const key = `${normalizeMetricName(name)}|${labelKey(labels)}`;
    this.counters.set(key, (this.counters.get(key) || 0) + amount);
  }

  observe(name, value, labels = {}) {
    if (!this.enabled || !Number.isFinite(Number(value))) return;
    const numeric = Number(value);
    const key = `${normalizeMetricName(name)}|${labelKey(labels)}`;
    const record = this.histograms.get(key) || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    record.count++;
    record.sum += numeric;
    record.min = Math.min(record.min, numeric);
    record.max = Math.max(record.max, numeric);
    this.histograms.set(key, record);
  }

  record(event) {
    if (!this.enabled || this.historyLimit === 0) return;
    this.history.push({ at: Date.now(), ...event });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  snapshot() {
    return {
      counters: Object.fromEntries(this.counters),
      histograms: Object.fromEntries(Array.from(this.histograms, ([key, value]) => [key, { ...value, avg: value.count ? value.sum / value.count : 0 }])),
      history: this.history.slice(),
    };
  }

  toPrometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      const { name, labels } = parseKey(key);
      lines.push(`${this.prefix}_${name}${formatLabels(labels)} ${value}`);
    }
    for (const [key, value] of this.histograms) {
      const { name, labels } = parseKey(key);
      const metric = `${this.prefix}_${name}`;
      const formatted = formatLabels(labels);
      lines.push(`${metric}_count${formatted} ${value.count}`);
      lines.push(`${metric}_sum${formatted} ${value.sum}`);
      if (value.count) {
        lines.push(`${metric}_min${formatted} ${value.min}`);
        lines.push(`${metric}_max${formatted} ${value.max}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.histograms.clear(); this.history.length = 0; }
}

module.exports = { ValidatorMetrics, normalizeMetricName, normalizeLabelName };
