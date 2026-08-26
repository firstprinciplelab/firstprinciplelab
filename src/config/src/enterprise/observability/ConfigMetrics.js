'use strict';

const DEFAULT_BUCKETS = Object.freeze([0.1, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, Infinity]);

function normalizeMetricName(name) {
  return String(name || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_').replace(/_+/g, '_');
}

function labelKey(labels = {}) {
  const entries = Object.entries(labels).sort(([left], [right]) => left.localeCompare(right));
  return entries.map(([key, value]) => `${key}=${String(value)}`).join(',');
}

function prometheusLabels(labels = {}) {
  const entries = Object.entries(labels);
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${normalizeMetricName(key)}="${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`).join(',')}}`;
}

export class ConfigMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = normalizeMetricName(options.prefix || 'rawnode_config');
    this.buckets = Object.freeze((options.buckets || DEFAULT_BUCKETS).slice().sort((a, b) => a - b));
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
  }

  inc(name, labels = {}, value = 1) {
    if (!this.enabled) return 0;
    const key = `${normalizeMetricName(name)}|${labelKey(labels)}`;
    const next = (this.counters.get(key)?.value || 0) + Number(value || 0);
    this.counters.set(key, { name: normalizeMetricName(name), labels: { ...labels }, value: next });
    return next;
  }

  gauge(name, labels = {}, value = 0) {
    if (!this.enabled) return value;
    const key = `${normalizeMetricName(name)}|${labelKey(labels)}`;
    this.gauges.set(key, { name: normalizeMetricName(name), labels: { ...labels }, value: Number(value || 0) });
    return value;
  }

  observe(name, labels = {}, value = 0) {
    if (!this.enabled) return value;
    const key = `${normalizeMetricName(name)}|${labelKey(labels)}`;
    const current = this.histograms.get(key) || {
      name: normalizeMetricName(name),
      labels: { ...labels },
      count: 0,
      sum: 0,
      min: Infinity,
      max: -Infinity,
      buckets: this.buckets.map((le) => ({ le, count: 0 })),
    };
    const numeric = Number(value || 0);
    current.count += 1;
    current.sum += numeric;
    current.min = Math.min(current.min, numeric);
    current.max = Math.max(current.max, numeric);
    for (const bucket of current.buckets) if (numeric <= bucket.le) bucket.count += 1;
    this.histograms.set(key, current);
    return numeric;
  }

  timer(name, labels = {}) {
    const started = performance.now();
    return () => this.observe(name, labels, performance.now() - started);
  }

  snapshot() {
    return Object.freeze({
      counters: Object.fromEntries(Array.from(this.counters.entries(), ([key, value]) => [key, { ...value, labels: { ...value.labels } }])),
      gauges: Object.fromEntries(Array.from(this.gauges.entries(), ([key, value]) => [key, { ...value, labels: { ...value.labels } }])),
      histograms: Object.fromEntries(Array.from(this.histograms.entries(), ([key, value]) => [key, { ...value, labels: { ...value.labels }, buckets: value.buckets.map((bucket) => ({ ...bucket })) }])),
    });
  }

  prometheus(prefix = this.prefix) {
    const lines = [];
    for (const metric of this.counters.values()) lines.push(`${prefix}_${metric.name}${prometheusLabels(metric.labels)} ${metric.value}`);
    for (const metric of this.gauges.values()) lines.push(`${prefix}_${metric.name}${prometheusLabels(metric.labels)} ${metric.value}`);
    for (const metric of this.histograms.values()) {
      for (const bucket of metric.buckets) {
        const labels = { ...metric.labels, le: bucket.le === Infinity ? '+Inf' : bucket.le };
        lines.push(`${prefix}_${metric.name}_bucket${prometheusLabels(labels)} ${bucket.count}`);
      }
      lines.push(`${prefix}_${metric.name}_count${prometheusLabels(metric.labels)} ${metric.count}`);
      lines.push(`${prefix}_${metric.name}_sum${prometheusLabels(metric.labels)} ${metric.sum}`);
      lines.push(`${prefix}_${metric.name}_min${prometheusLabels(metric.labels)} ${Number.isFinite(metric.min) ? metric.min : 0}`);
      lines.push(`${prefix}_${metric.name}_max${prometheusLabels(metric.labels)} ${Number.isFinite(metric.max) ? metric.max : 0}`);
    }
    return `${lines.join('\n')}${lines.length ? '\n' : ''}`;
  }
}

export default ConfigMetrics;
