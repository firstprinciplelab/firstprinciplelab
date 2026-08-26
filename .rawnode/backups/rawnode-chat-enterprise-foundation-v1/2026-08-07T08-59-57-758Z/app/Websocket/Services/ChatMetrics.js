'use strict';

import { performance } from 'node:perf_hooks';

const COUNTERS = Object.freeze([
  'connections','disconnections','roomJoins','roomLeaves','roomsCreated',
  'messagesAccepted','messagesRejected','messagesBroadcast','messagesEdited','messagesDeleted',
  'acknowledgements','databaseOperations','duplicateIdempotencyHits','validationFailures',
  'rateLimitRejections','routeErrors','typingStarted','typingStopped','readUpdates',
  'outboxPublished','outboxReplayed','outboxFailures','protocolMismatches',
  'sessionRevalidations','sessionRevalidationFailures','roomMetadataRepairs',
  'roomMetadataRepairFailures','roomMetadataRepairDropped',
]);

export default class ChatMetrics {
  constructor(options = {}) {
    this.maximumSamples = Math.max(16, Number(options.maximumSamples) || 512);
    this.createdAt = Date.now();
    this.counters = Object.fromEntries(COUNTERS.map((name) => [name, 0]));
    this.gauges = { activeSockets: 0, activeRooms: 0, typingUsers: 0, outboxBacklog: 0, outboxOldestAgeMs: 0 };
    this.samples = { acknowledgementMs: [], databaseMs: [], deliveryMs: [], roomJoinMs: [] };
    this.lastError = null;
  }
  increment(name, amount = 1) { if (!(name in this.counters)) this.counters[name] = 0; this.counters[name] += Number(amount) || 0; return this.counters[name]; }
  gauge(name, value) { this.gauges[name] = Math.max(0, Number(value) || 0); return this.gauges[name]; }
  observe(name, value) { const sample = Math.max(0, Number(value) || 0); const bucket = this.samples[name] || (this.samples[name] = []); bucket.push(sample); if (bucket.length > this.maximumSamples) bucket.splice(0, bucket.length - this.maximumSamples); return sample; }
  begin() { return performance.now(); }
  endDatabase(startedAt) { this.increment('databaseOperations'); return this.observe('databaseMs', performance.now() - startedAt); }
  endAcknowledgement(startedAt) { this.increment('acknowledgements'); return this.observe('acknowledgementMs', performance.now() - startedAt); }
  error(error) { this.lastError = { code: error?.code || null, message: error?.message || String(error), at: Date.now() }; return this.lastError; }
  snapshot() {
    const latency = Object.create(null);
    for (const [name, values] of Object.entries(this.samples)) latency[name] = summarize(values);
    return Object.freeze({ createdAt: this.createdAt, uptimeMs: Date.now() - this.createdAt, counters: { ...this.counters }, gauges: { ...this.gauges }, latency, lastError: this.lastError ? { ...this.lastError } : null, at: Date.now() });
  }
  prometheus(prefix = 'rawnode_chat') {
    const clean = String(prefix || 'rawnode_chat').replace(/[^a-zA-Z0-9_:]/g, '_');
    const lines = [];
    for (const [name, value] of Object.entries(this.counters)) lines.push(`${clean}_${snake(name)}_total ${Number(value) || 0}`);
    for (const [name, value] of Object.entries(this.gauges)) lines.push(`${clean}_${snake(name)} ${Number(value) || 0}`);
    for (const [name, values] of Object.entries(this.samples)) {
      const summary = summarize(values);
      lines.push(`${clean}_${snake(name)}_count ${summary.count}`);
      lines.push(`${clean}_${snake(name)}_average ${summary.average}`);
      lines.push(`${clean}_${snake(name)}_p95 ${summary.p95}`);
      lines.push(`${clean}_${snake(name)}_p99 ${summary.p99}`);
      lines.push(`${clean}_${snake(name)}_max ${summary.max}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
function summarize(values = []) {
  if (!values.length) return { count: 0, average: 0, p95: 0, p99: 0, max: 0 };
  const sorted = values.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return { count: sorted.length, average: sum / sorted.length, p95: percentile(sorted, 0.95), p99: percentile(sorted, 0.99), max: sorted[sorted.length - 1] };
}
function percentile(sorted, ratio) { return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))] || 0; }
function snake(value) { return String(value).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(); }
