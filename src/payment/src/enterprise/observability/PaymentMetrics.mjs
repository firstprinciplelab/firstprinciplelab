'use strict';

const DEFAULT_BUCKETS = Object.freeze([0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60]);

function normalizeName(value) {
  return String(value || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_');
}

function normalizeLabels(labels = {}) {
  return Object.entries(labels)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [normalizeName(key), String(value)])
    .sort(([a], [b]) => a.localeCompare(b));
}

function labelKey(labels) {
  return normalizeLabels(labels).map(([key, value]) => `${key}=${value}`).join('|');
}

function formatLabels(labels = {}, extra = null) {
  const entries = normalizeLabels(extra ? { ...labels, ...extra } : labels);
  if (!entries.length) return '';
  const body = entries.map(([key, value]) => `${key}="${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`).join(',');
  return `{${body}}`;
}

export class PaymentMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = normalizeName(options.prefix || 'rawnode_payment');
    this.maxSeries = Number.isInteger(options.maxSeries) ? options.maxSeries : 2_048;
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.droppedSeries = 0;
  }

  increment(name, value = 1, labels = {}) {
    if (!this.enabled) return 0;
    const metric = normalizeName(name);
    const key = `${metric}|${labelKey(labels)}`;
    if (!this.#allowSeries(this.counters, key)) return 0;
    const record = this.counters.get(key) || { name: metric, labels: { ...labels }, value: 0 };
    record.value += Number(value) || 0;
    this.counters.set(key, record);
    return record.value;
  }

  gauge(name, value, labels = {}) {
    if (!this.enabled) return Number(value) || 0;
    const metric = normalizeName(name);
    const key = `${metric}|${labelKey(labels)}`;
    if (!this.#allowSeries(this.gauges, key)) return 0;
    this.gauges.set(key, { name: metric, labels: { ...labels }, value: Number(value) || 0 });
    return Number(value) || 0;
  }

  observe(name, value, labels = {}, buckets = DEFAULT_BUCKETS) {
    if (!this.enabled) return;
    const metric = normalizeName(name);
    const key = `${metric}|${labelKey(labels)}`;
    if (!this.#allowSeries(this.histograms, key)) return;
    let record = this.histograms.get(key);
    if (!record) {
      record = {
        name: metric,
        labels: { ...labels },
        count: 0,
        sum: 0,
        buckets: buckets.map((upper) => ({ upper, count: 0 })),
      };
      this.histograms.set(key, record);
    }
    const number = Number(value) || 0;
    record.count++;
    record.sum += number;
    for (const bucket of record.buckets) if (number <= bucket.upper) bucket.count++;
  }

  timer(name, labels = {}) {
    const start = process.hrtime.bigint();
    return (extraLabels = {}) => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      this.observe(name, seconds, { ...labels, ...extraLabels });
      return seconds;
    };
  }

  snapshot() {
    return {
      prefix: this.prefix,
      counters: Array.from(this.counters.values()).map((value) => ({ ...value, labels: { ...value.labels } })),
      gauges: Array.from(this.gauges.values()).map((value) => ({ ...value, labels: { ...value.labels } })),
      histograms: Array.from(this.histograms.values()).map((value) => ({
        ...value,
        labels: { ...value.labels },
        buckets: value.buckets.map((bucket) => ({ ...bucket })),
      })),
      droppedSeries: this.droppedSeries,
    };
  }

  prometheus() {
    const lines = [];
    for (const record of this.counters.values()) {
      lines.push(`${this.prefix}_${record.name}_total${formatLabels(record.labels)} ${record.value}`);
    }
    for (const record of this.gauges.values()) {
      lines.push(`${this.prefix}_${record.name}${formatLabels(record.labels)} ${record.value}`);
    }
    for (const record of this.histograms.values()) {
      for (const bucket of record.buckets) {
        lines.push(`${this.prefix}_${record.name}_bucket${formatLabels(record.labels, { le: bucket.upper })} ${bucket.count}`);
      }
      lines.push(`${this.prefix}_${record.name}_bucket${formatLabels(record.labels, { le: '+Inf' })} ${record.count}`);
      lines.push(`${this.prefix}_${record.name}_sum${formatLabels(record.labels)} ${record.sum}`);
      lines.push(`${this.prefix}_${record.name}_count${formatLabels(record.labels)} ${record.count}`);
    }
    lines.push(`${this.prefix}_metrics_dropped_series_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  reset() {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.droppedSeries = 0;
  }

  #allowSeries(map, key) {
    if (map.has(key)) return true;
    const total = this.counters.size + this.gauges.size + this.histograms.size;
    if (total < this.maxSeries) return true;
    this.droppedSeries++;
    return false;
  }
}

export default PaymentMetrics;
