'use strict';

function normalizeMetricName(value) {
  const name = String(value || '').replace(/[^A-Za-z0-9_:]/g, '_');
  return /^[A-Za-z_:]/.test(name) ? name : `_${name}`;
}
function normalizeLabelName(value) {
  const name = String(value || '').replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(name) ? name : `_${name}`;
}
function normalizeLabelValue(value, maximum = 128) {
  const text = String(value ?? '').replace(/[\0\r\n]/g, ' ').slice(0, maximum);
  return text || 'unknown';
}
function labelEntries(labels = {}, options = {}) {
  const allowed = options.allowedLabels?.length ? new Set(options.allowedLabels) : null;
  return Object.keys(labels).sort().filter((key) => !allowed || allowed.has(key)).slice(0, options.maxLabels || 16).map((key) => [normalizeLabelName(key), normalizeLabelValue(labels[key], options.maxLabelValueBytes || 128)]);
}
function labelKey(labels = {}, options = {}) { return JSON.stringify(labelEntries(labels, options)); }
function parseKey(key) { const separator = key.indexOf('|'); const name = separator === -1 ? key : key.slice(0, separator); const raw = separator === -1 ? '[]' : key.slice(separator + 1); try { return { name, labels: JSON.parse(raw) }; } catch { return { name, labels: [] }; } }
function escapeLabelValue(value) { return String(value).replace(/[\\"\n]/g, (character) => ({ '\\': '\\\\', '"': '\\"', '\n': '\\n' })[character]); }
function formatLabels(entries = []) { if (!entries.length) return ''; return `{${entries.map(([key, value]) => `${normalizeLabelName(key)}="${escapeLabelValue(value)}"`).join(',')}}`; }
function approximateBytes(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 256; } }

class ValidatorMetrics {
  constructor(options = {}) {
    this.prefix = normalizeMetricName(options.prefix || 'rawnode_validator');
    this.enabled = options.enabled !== false;
    this.historyLimit = Math.max(0, Number(options.historyLimit || 256));
    this.historyMaxBytes = Math.max(0, Number(options.historyMaxBytes || 2 * 1024 * 1024));
    this.maxSeriesPerMetric = Math.max(1, Number(options.maxSeriesPerMetric || options.maxSeries || 128));
    this.maxLabels = Math.max(0, Number(options.maxLabels || 16));
    this.maxLabelValueBytes = Math.max(8, Number(options.maxLabelValueBytes || 128));
    this.allowedLabels = Array.isArray(options.allowedLabels) ? [...options.allowedLabels] : null;
    this.counters = new Map();
    this.histograms = new Map();
    this.series = new Map();
    this.history = [];
    this.historyBytes = 0;
    this.droppedSeries = 0;
    this.droppedHistory = 0;
  }

  _key(name, labels) {
    const metric = normalizeMetricName(name);
    const normalizedLabels = labelEntries(labels, this);
    const seriesKey = JSON.stringify(normalizedLabels);
    const values = this.series.get(metric) || new Set();
    if (!values.has(seriesKey)) {
      if (values.size >= this.maxSeriesPerMetric) { this.droppedSeries++; return null; }
      values.add(seriesKey);
      this.series.set(metric, values);
    }
    return `${metric}|${seriesKey}`;
  }

  increment(name, labels = {}, amount = 1) {
    if (!this.enabled || !Number.isFinite(Number(amount))) return;
    const key = this._key(name, labels); if (!key) return;
    this.counters.set(key, (this.counters.get(key) || 0) + Number(amount));
  }

  observe(name, value, labels = {}) {
    if (!this.enabled || !Number.isFinite(Number(value))) return;
    const numeric = Number(value);
    const key = this._key(name, labels); if (!key) return;
    const record = this.histograms.get(key) || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    record.count++; record.sum += numeric; record.min = Math.min(record.min, numeric); record.max = Math.max(record.max, numeric);
    this.histograms.set(key, record);
  }

  record(event) {
    if (!this.enabled || this.historyLimit === 0 || this.historyMaxBytes === 0) return;
    const entry = { at: Date.now(), ...event };
    const bytes = approximateBytes(entry);
    if (bytes > this.historyMaxBytes) { this.droppedHistory++; return; }
    this.history.push({ ...entry, __bytes: bytes });
    this.historyBytes += bytes;
    while (this.history.length > this.historyLimit || this.historyBytes > this.historyMaxBytes) {
      const removed = this.history.shift();
      this.historyBytes = Math.max(0, this.historyBytes - Number(removed?.__bytes || 0));
      this.droppedHistory++;
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      limits: { maxSeriesPerMetric: this.maxSeriesPerMetric, maxLabels: this.maxLabels, maxLabelValueBytes: this.maxLabelValueBytes, historyLimit: this.historyLimit, historyMaxBytes: this.historyMaxBytes },
      counters: Object.fromEntries(this.counters),
      histograms: Object.fromEntries(Array.from(this.histograms, ([key, value]) => [key, { ...value, avg: value.count ? value.sum / value.count : 0 }])),
      series: Object.fromEntries([...this.series].map(([name, values]) => [name, values.size])),
      droppedSeries: this.droppedSeries,
      droppedHistory: this.droppedHistory,
      historyBytes: this.historyBytes,
      history: this.history.map(({ __bytes, ...entry }) => entry),
    };
  }

  toPrometheus() {
    const lines = [];
    for (const [key, value] of this.counters) { const { name, labels } = parseKey(key); lines.push(`${this.prefix}_${name}${formatLabels(labels)} ${value}`); }
    for (const [key, value] of this.histograms) {
      const { name, labels } = parseKey(key); const metric = `${this.prefix}_${name}`; const formatted = formatLabels(labels);
      lines.push(`${metric}_count${formatted} ${value.count}`); lines.push(`${metric}_sum${formatted} ${value.sum}`);
      if (value.count) { lines.push(`${metric}_min${formatted} ${value.min}`); lines.push(`${metric}_max${formatted} ${value.max}`); }
    }
    lines.push(`${this.prefix}_metric_series_dropped_total ${this.droppedSeries}`);
    lines.push(`${this.prefix}_history_dropped_total ${this.droppedHistory}`);
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.histograms.clear(); this.series.clear(); this.history.length = 0; this.historyBytes = 0; this.droppedSeries = 0; this.droppedHistory = 0; }
}

module.exports = { ValidatorMetrics, normalizeMetricName, normalizeLabelName, normalizeLabelValue, labelKey };
