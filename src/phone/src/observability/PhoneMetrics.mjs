'use strict';

function key(name, labels = {}) {
  const suffix = Object.keys(labels).sort().map((label) => `${label}=${String(labels[label])}`).join(',');
  return suffix ? `${name}{${suffix}}` : name;
}

export class PhoneMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_phone';
    this.maxSeries = Math.max(32, Number(options.maxSeries) || 2048);
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.providerStats = new Map();
    this.startedAt = Date.now();
  }

  increment(name, labels = {}, amount = 1) {
    if (!this.enabled) return;
    const metric = key(name, labels);
    if (!this.counters.has(metric) && this.counters.size >= this.maxSeries) return;
    this.counters.set(metric, (this.counters.get(metric) || 0) + amount);
  }
  gauge(name, value, labels = {}) {
    if (!this.enabled) return;
    const metric = key(name, labels);
    if (!this.gauges.has(metric) && this.gauges.size >= this.maxSeries) return;
    this.gauges.set(metric, Number(value) || 0);
  }
  observe(name, value, labels = {}) {
    if (!this.enabled) return;
    const metric = key(name, labels);
    if (!this.histograms.has(metric) && this.histograms.size >= this.maxSeries) return;
    const record = this.histograms.get(metric) || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    const number = Number(value) || 0;
    record.count += 1; record.sum += number; record.min = Math.min(record.min, number); record.max = Math.max(record.max, number);
    this.histograms.set(metric, record);
  }
  recordProvider(provider, success, latencyMs) {
    const stat = this.providerStats.get(provider) || { attempts: 0, successes: 0, failures: 0, latencyTotal: 0, averageLatency: 0, successRate: 1 };
    stat.attempts += 1;
    if (success) stat.successes += 1; else stat.failures += 1;
    stat.latencyTotal += Number(latencyMs) || 0;
    stat.averageLatency = stat.attempts ? stat.latencyTotal / stat.attempts : 0;
    stat.successRate = stat.attempts ? stat.successes / stat.attempts : 1;
    this.providerStats.set(provider, stat);
  }
  provider(provider) { return { ...(this.providerStats.get(provider) || { attempts: 0, successes: 0, failures: 0, averageLatency: 0, successRate: 1 }) }; }
  legacySnapshot() {
    const totalSends = this._sum('logical_requests_total');
    const totalSuccesses = this._sum('messages_accepted_total');
    const totalFailures = this._sum('messages_failed_total');
    const latency = Array.from(this.histograms.entries()).filter(([name]) => name.startsWith('delivery_duration_ms')).reduce((acc, [, rec]) => ({ count: acc.count + rec.count, sum: acc.sum + rec.sum }), { count: 0, sum: 0 });
    return { totalSends, totalSuccesses, totalFailures, totalResponseTime: latency.sum, averageResponseTime: latency.count ? latency.sum / latency.count : 0 };
  }
  _sum(prefix) { return Array.from(this.counters.entries()).filter(([name]) => name.startsWith(prefix)).reduce((sum, [, value]) => sum + value, 0); }
  snapshot() {
    return {
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: Object.fromEntries(Array.from(this.histograms, ([name, value]) => [name, { ...value, average: value.count ? value.sum / value.count : 0 }])),
      providers: Object.fromEntries(Array.from(this.providerStats, ([name, value]) => [name, { ...value }])),
      legacy: this.legacySnapshot(),
    };
  }
  toPrometheus() {
    const lines = [];
    for (const [name, value] of this.counters) lines.push(`${this.prefix}_${name.replace(/[{}=,.-]/g, '_')} ${value}`);
    for (const [name, value] of this.gauges) lines.push(`${this.prefix}_${name.replace(/[{}=,.-]/g, '_')} ${value}`);
    for (const [name, record] of this.histograms) {
      const base = `${this.prefix}_${name.replace(/[{}=,.-]/g, '_')}`;
      lines.push(`${base}_count ${record.count}`, `${base}_sum ${record.sum}`, `${base}_min ${Number.isFinite(record.min) ? record.min : 0}`, `${base}_max ${Number.isFinite(record.max) ? record.max : 0}`);
    }
    return `${lines.join('\n')}\n`;
  }
}

export default PhoneMetrics;
