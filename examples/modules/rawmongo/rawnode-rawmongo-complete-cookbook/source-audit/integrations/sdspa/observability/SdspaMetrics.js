'use strict';

const DEFAULT_COUNTERS = Object.freeze([
  'requests', 'navigationRequests', 'fullRequests', 'responses', 'errors',
  'componentResponses', 'documentResponses', 'cacheHits', 'cacheMisses',
  'prefetches', 'fallbacks', 'protocolErrors',
]);

export class SdspaMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || 'rawnode_sdspa');
    this.counters = new Map(DEFAULT_COUNTERS.map((name) => [name, 0]));
    this.durations = new Map();
    this.last = Object.create(null);
  }

  increment(name, amount = 1) {
    if (!this.enabled) return 0;
    const value = (this.counters.get(name) || 0) + Number(amount || 0);
    this.counters.set(name, value);
    return value;
  }

  observe(name, value) {
    if (!this.enabled || !Number.isFinite(Number(value))) return;
    const number = Number(value);
    const current = this.durations.get(name) || { count: 0, sum: 0, min: Number.POSITIVE_INFINITY, max: 0 };
    current.count++;
    current.sum += number;
    current.min = Math.min(current.min, number);
    current.max = Math.max(current.max, number);
    this.durations.set(name, current);
  }

  time(name) {
    const started = performance.now();
    return () => this.observe(name, performance.now() - started);
  }

  mark(name, value) { this.last[name] = value; }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      counters: Object.fromEntries(this.counters),
      durations: Object.fromEntries([...this.durations].map(([name, value]) => [name, {
        ...value,
        average: value.count ? value.sum / value.count : 0,
        min: Number.isFinite(value.min) ? value.min : 0,
      }])),
      last: { ...this.last },
    };
  }

  prometheus() {
    const lines = [];
    for (const [name, value] of this.counters) lines.push(`${this.prefix}_${snake(name)} ${value}`);
    for (const [name, value] of this.durations) {
      const key = `${this.prefix}_${snake(name)}`;
      lines.push(`${key}_count ${value.count}`);
      lines.push(`${key}_sum ${value.sum}`);
      lines.push(`${key}_min ${Number.isFinite(value.min) ? value.min : 0}`);
      lines.push(`${key}_max ${value.max}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
function snake(value) { return String(value).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9_]/g, '_').toLowerCase(); }
export default SdspaMetrics;
