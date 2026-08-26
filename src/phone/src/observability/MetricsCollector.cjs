"use strict";

const DEFAULT_BUCKETS = Object.freeze([5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000]);

class MetricsCollector {
  constructor(options = {}) {
    this.prefix = String(options.prefix || 'rawnode_phone').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.enabled = options.enabled !== false;
    this.historyLimit = Math.max(0, Number(options.historyLimit || 512));
    this.data = {
      totalSends: 0,
      totalSuccesses: 0,
      totalFailures: 0,
      totalResponseTime: 0,
      totalCompleted: 0,
      providerAttempts: 0,
      retries: 0,
      fallbacks: 0,
      ambiguous: 0,
      queued: 0,
      delivered: 0,
      receipts: 0,
      webhookFailures: 0,
      idempotencyHits: 0,
      suppressed: 0,
      rateLimitWaits: 0,
      hookFailures: 0,
    };
    this.providers = new Map();
    this.latency = { count: 0, sum: 0, buckets: new Map(DEFAULT_BUCKETS.map((bucket) => [bucket, 0])) };
    this.history = [];
  }

  recordSend(meta = {}) { this.data.totalSends++; this._history('send', meta); }
  recordSuccess(responseTime = 0, meta = {}) {
    const ms = finite(responseTime);
    this.data.totalSuccesses++;
    this.data.totalCompleted++;
    this.data.totalResponseTime += ms;
    this._observe(ms);
    this._provider(meta.provider, 'successes', ms);
    this._history('success', { ...meta, durationMs: ms });
  }
  recordFailure(responseTime = 0, meta = {}) {
    const ms = finite(responseTime);
    this.data.totalFailures++;
    this.data.totalCompleted++;
    this.data.totalResponseTime += ms;
    this._observe(ms);
    this._provider(meta.provider, 'failures', ms);
    this._history('failure', { ...meta, durationMs: ms });
  }
  recordAttempt(provider, meta = {}) { this.data.providerAttempts++; this._provider(provider, 'attempts'); this._history('attempt', { provider, ...meta }); }
  recordRetry(provider) { this.data.retries++; this._provider(provider, 'retries'); }
  recordFallback(from, to) { this.data.fallbacks++; this._history('fallback', { from, to }); }
  recordAmbiguous(provider) { this.data.ambiguous++; this._provider(provider, 'ambiguous'); }
  recordQueued(meta = {}) { this.data.queued++; this._history('queued', meta); }
  recordReceipt(status, meta = {}) { this.data.receipts++; if (status === 'delivered') this.data.delivered++; this._history('receipt', { status, ...meta }); }
  recordWebhookFailure(meta = {}) { this.data.webhookFailures++; this._history('webhook_failure', meta); }
  recordIdempotencyHit() { this.data.idempotencyHits++; }
  recordSuppressed(meta = {}) { this.data.suppressed++; this._history('suppressed', meta); }
  recordRateLimitWait(ms = 0) { this.data.rateLimitWaits++; this._history('rate_limit_wait', { durationMs: finite(ms) }); }
  recordHookFailure(hook) { this.data.hookFailures++; this._history('hook_failure', { hook }); }

  getAverageResponseTime() { return this.data.totalCompleted ? this.data.totalResponseTime / this.data.totalCompleted : 0; }
  getMetrics() {
    return {
      ...this.data,
      averageResponseTime: this.getAverageResponseTime(),
      providers: Object.fromEntries(Array.from(this.providers.entries()).map(([key, value]) => [key, { ...value }])),
    };
  }
  snapshot() { return { ...this.getMetrics(), latency: this._latencySnapshot(), history: this.history.slice() }; }

  prometheus() {
    const p = this.prefix;
    const lines = [];
    for (const [key, value] of Object.entries(this.data)) lines.push(`${p}_${snake(key)} ${value}`);
    lines.push(`${p}_response_time_milliseconds_sum ${this.latency.sum}`);
    lines.push(`${p}_response_time_milliseconds_count ${this.latency.count}`);
    let cumulative = 0;
    for (const [bucket, count] of this.latency.buckets) {
      cumulative += count;
      lines.push(`${p}_response_time_milliseconds_bucket{le="${bucket}"} ${cumulative}`);
    }
    lines.push(`${p}_response_time_milliseconds_bucket{le="+Inf"} ${this.latency.count}`);
    for (const [provider, stats] of this.providers) {
      for (const [key, value] of Object.entries(stats)) {
        if (typeof value !== 'number') continue;
        lines.push(`${p}_provider_${snake(key)}{provider="${escapeLabel(provider)}"} ${value}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  _provider(provider, key, duration = 0) {
    if (!provider) return;
    const name = String(provider);
    const stats = this.providers.get(name) || { attempts: 0, successes: 0, failures: 0, retries: 0, ambiguous: 0, latencyMs: 0 };
    stats[key] = (stats[key] || 0) + 1;
    if (duration) stats.latencyMs += duration;
    this.providers.set(name, stats);
  }
  _observe(ms) {
    this.latency.count++;
    this.latency.sum += ms;
    for (const [bucket, count] of this.latency.buckets) {
      if (ms <= bucket) { this.latency.buckets.set(bucket, count + 1); break; }
    }
  }
  _latencySnapshot() { return { count: this.latency.count, sum: this.latency.sum, buckets: Object.fromEntries(this.latency.buckets) }; }
  _history(type, meta) {
    if (!this.historyLimit) return;
    this.history.push({ type, at: Date.now(), ...sanitizeMeta(meta) });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }
}

function finite(value) { const number = Number(value); return Number.isFinite(number) && number >= 0 ? number : 0; }
function snake(value) { return String(value).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(); }
function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }
function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const key of ['provider', 'attempt', 'code', 'status', 'durationMs', 'from', 'to', 'jobId', 'messageId']) if (meta[key] != null) out[key] = meta[key];
  return out;
}

module.exports = { MetricsCollector };
