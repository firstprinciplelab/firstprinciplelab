'use strict';

const DURATION_BUCKETS = Object.freeze([5, 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, 30_000, Number.POSITIVE_INFINITY]);

export class HttpMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || 'rawnode_axios').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.createdAt = Date.now();
    this.counters = Object.create(null);
    this.gauges = Object.create(null);
    this.durationBuckets = new Array(DURATION_BUCKETS.length).fill(0);
    this.durationSumMs = 0;
    this.durationCount = 0;
    this.statusClasses = Object.create(null);
    this.methods = Object.create(null);
    this.errors = Object.create(null);
  }

  increment(name, amount = 1) {
    if (!this.enabled) return 0;
    const key = normalize(name);
    return this.counters[key] = (this.counters[key] || 0) + Number(amount || 0);
  }
  gauge(name, value) { if (this.enabled) this.gauges[normalize(name)] = Number(value) || 0; return value; }
  method(method) { if (this.enabled) this.methods[String(method || 'UNKNOWN').toUpperCase()] = (this.methods[String(method || 'UNKNOWN').toUpperCase()] || 0) + 1; }
  status(status) {
    if (!this.enabled || !Number.isFinite(Number(status))) return;
    const group = `${Math.floor(Number(status) / 100)}xx`;
    this.statusClasses[group] = (this.statusClasses[group] || 0) + 1;
  }
  error(code) { if (this.enabled) this.errors[String(code || 'UNKNOWN')] = (this.errors[String(code || 'UNKNOWN')] || 0) + 1; }
  observeDuration(ms) {
    if (!this.enabled) return;
    const value = Math.max(0, Number(ms) || 0);
    this.durationSumMs += value;
    this.durationCount++;
    for (let index = 0; index < DURATION_BUCKETS.length; index++) if (value <= DURATION_BUCKETS[index]) this.durationBuckets[index]++;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      uptimeMs: Date.now() - this.createdAt,
      counters: { ...this.counters },
      gauges: { ...this.gauges },
      methods: { ...this.methods },
      statusClasses: { ...this.statusClasses },
      errors: { ...this.errors },
      duration: {
        count: this.durationCount,
        sumMs: this.durationSumMs,
        averageMs: this.durationCount ? this.durationSumMs / this.durationCount : 0,
        buckets: DURATION_BUCKETS.map((le, index) => ({ le: Number.isFinite(le) ? le : '+Inf', count: this.durationBuckets[index] })),
      },
    };
  }

  prometheus() {
    const lines = [];
    const prefix = this.prefix;
    for (const [name, value] of Object.entries(this.counters)) lines.push(`${prefix}_${normalize(name)}_total ${value}`);
    for (const [name, value] of Object.entries(this.gauges)) lines.push(`${prefix}_${normalize(name)} ${value}`);
    for (const [method, value] of Object.entries(this.methods)) lines.push(`${prefix}_requests_method_total{method="${escapeLabel(method)}"} ${value}`);
    for (const [statusClass, value] of Object.entries(this.statusClasses)) lines.push(`${prefix}_responses_status_class_total{class="${statusClass}"} ${value}`);
    for (const [code, value] of Object.entries(this.errors)) lines.push(`${prefix}_errors_total{code="${escapeLabel(code)}"} ${value}`);
    for (let index = 0; index < DURATION_BUCKETS.length; index++) {
      const le = Number.isFinite(DURATION_BUCKETS[index]) ? DURATION_BUCKETS[index] / 1_000 : '+Inf';
      lines.push(`${prefix}_request_duration_seconds_bucket{le="${le}"} ${this.durationBuckets[index]}`);
    }
    lines.push(`${prefix}_request_duration_seconds_count ${this.durationCount}`);
    lines.push(`${prefix}_request_duration_seconds_sum ${this.durationSumMs / 1_000}`);
    return `${lines.join('\n')}\n`;
  }
}

function normalize(value) { return String(value || 'unknown').toLowerCase().replace(/[^a-z0-9_:]/g, '_'); }
function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }
