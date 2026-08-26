function metricName(name) {
  if (!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(name)) throw new TypeError(`Invalid metric name: ${name}`);
  return name;
}

function escapeLabel(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('"', '\\"');
}

function keyFor(labels) {
  return Object.keys(labels).sort().map((key) => `${key}=${labels[key]}`).join('\u0000');
}

function formatLabels(labels) {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) return '';
  return `{${keys.map((key) => `${key}="${escapeLabel(labels[key])}"`).join(',')}}`;
}

export class MetricRegistry {
  #metrics = new Map();
  #maxSeries;

  constructor({ maxSeriesPerMetric = 128 } = {}) {
    if (!Number.isSafeInteger(maxSeriesPerMetric) || maxSeriesPerMetric < 1) {
      throw new TypeError('maxSeriesPerMetric must be a positive safe integer');
    }
    this.#maxSeries = maxSeriesPerMetric;
  }

  counter(name, help, labelNames = []) { return this.#get(name, 'counter', help, labelNames); }
  gauge(name, help, labelNames = []) { return this.#get(name, 'gauge', help, labelNames); }

  #get(name, type, help, labelNames) {
    metricName(name);
    const existing = this.#metrics.get(name);
    if (existing) {
      if (existing.type !== type) throw new TypeError(`Metric ${name} already has type ${existing.type}`);
      return existing.api;
    }
    const allowed = new Set(labelNames);
    const series = new Map();
    const mutate = (labels, fn) => {
      const normalized = labels ?? {};
      for (const key of Object.keys(normalized)) {
        if (!allowed.has(key)) throw new TypeError(`Undeclared label ${key} for ${name}`);
      }
      const key = keyFor(normalized);
      let entry = series.get(key);
      if (!entry) {
        if (series.size >= this.#maxSeries) throw new RangeError(`Metric ${name} exceeded its series limit`);
        entry = { labels: { ...normalized }, value: 0 };
        series.set(key, entry);
      }
      entry.value = fn(entry.value);
      return entry.value;
    };
    const api = type === 'counter'
      ? Object.freeze({ inc: (labels = {}, value = 1) => mutate(labels, (old) => old + value) })
      : Object.freeze({
          inc: (labels = {}, value = 1) => mutate(labels, (old) => old + value),
          dec: (labels = {}, value = 1) => mutate(labels, (old) => old - value),
          set: (labels = {}, value) => mutate(labels, () => value),
        });
    this.#metrics.set(name, { name, type, help, series, api });
    return api;
  }

  toPrometheus() {
    const lines = [];
    for (const metric of [...this.#metrics.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      lines.push(`# HELP ${metric.name} ${String(metric.help).replaceAll('\n', ' ')}`);
      lines.push(`# TYPE ${metric.name} ${metric.type}`);
      for (const entry of metric.series.values()) {
        lines.push(`${metric.name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }
}
