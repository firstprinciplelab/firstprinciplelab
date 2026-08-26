'use strict';

const DEFAULT_BUCKETS = Object.freeze([0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5]);

function labelKey(labels = {}) {
  return Object.keys(labels).sort().map((key) => `${key}=${String(labels[key])}`).join(',');
}

function metricKey(name, labels) {
  const suffix = labelKey(labels);
  return suffix ? `${name}{${suffix}}` : name;
}

export class EditorMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || options.metricsPrefix || 'rawnode_editor').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 512);
    this.counters = new Map();
    this.histograms = new Map();
    this.history = [];
  }

  inc(name, labels = {}, value = 1) {
    if (!this.enabled) return;
    const key = metricKey(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + Number(value || 0));
  }

  observe(name, seconds, labels = {}, buckets = DEFAULT_BUCKETS) {
    if (!this.enabled) return;
    const key = metricKey(name, labels);
    let histogram = this.histograms.get(key);
    if (!histogram) {
      histogram = { buckets: [...buckets], counts: new Array(buckets.length + 1).fill(0), sum: 0, count: 0 };
      this.histograms.set(key, histogram);
    }
    const value = Number(seconds) || 0;
    let index = histogram.buckets.findIndex((bucket) => value <= bucket);
    if (index === -1) index = histogram.counts.length - 1;
    histogram.counts[index]++;
    histogram.sum += value;
    histogram.count++;
  }

  start(name, labels = {}) {
    const started = process.hrtime.bigint();
    return (extra = {}) => {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      this.observe(name, seconds, { ...labels, ...(extra.labels || {}) });
      if (this.historyLimit > 0) {
        this.history.push({ name, labels: { ...labels, ...(extra.labels || {}) }, seconds, at: Date.now(), error: extra.error || null });
        if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
      }
      return seconds;
    };
  }

  snapshot() {
    return {
      counters: Object.fromEntries(this.counters),
      histograms: Object.fromEntries(Array.from(this.histograms, ([key, value]) => [key, {
        buckets: [...value.buckets], counts: [...value.counts], sum: value.sum, count: value.count,
      }])),
      history: this.history.slice(),
    };
  }

  prometheus() {
    const lines = [];
    for (const [raw, value] of this.counters) lines.push(`${this.prefix}_${raw} ${value}`);
    for (const [raw, histogram] of this.histograms) {
      const brace = raw.indexOf('{');
      const name = brace === -1 ? raw : raw.slice(0, brace);
      const labels = brace === -1 ? '' : raw.slice(brace + 1, -1);
      let cumulative = 0;
      for (let i = 0; i < histogram.counts.length; i++) {
        cumulative += histogram.counts[i];
        const le = i < histogram.buckets.length ? histogram.buckets[i] : '+Inf';
        const extra = labels ? `${labels},le="${le}"` : `le="${le}"`;
        lines.push(`${this.prefix}_${name}_bucket{${extra}} ${cumulative}`);
      }
      const baseLabels = labels ? `{${labels}}` : '';
      lines.push(`${this.prefix}_${name}_sum${baseLabels} ${histogram.sum}`);
      lines.push(`${this.prefix}_${name}_count${baseLabels} ${histogram.count}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
