'use strict';
// app/Websocket/Services/ChatMetrics.js

import { performance } from 'node:perf_hooks';

const COUNTERS = Object.freeze([
  'connections',
  'disconnections',
  'roomJoins',
  'roomLeaves',
  'roomsCreated',
  'messagesAccepted',
  'messagesRejected',
  'messagesBroadcast',
  'messagesEdited',
  'messagesDeleted',
  'acknowledgements',
  'databaseOperations',
  'duplicateIdempotencyHits',
  'validationFailures',
  'rateLimitRejections',
  'routeErrors',
  'typingStarted',
  'typingStopped',
  'readUpdates',
  'roomMetadataRepairs',
  'roomMetadataRepairFailures',
  'roomMetadataRepairDropped',
  'protocolReady',
  'bootFailures',
]);

export default class ChatMetrics {
  constructor(options = {}) {
    this.maximumSamples = Math.max(16, Number(options.maximumSamples) || 512);
    this.createdAt = Date.now();
    this.counters = Object.fromEntries(COUNTERS.map((name) => [name, 0]));
    this.gauges = {
      activeSockets: 0,
      activeRooms: 0,
      typingUsers: 0,
    };
    this.samples = {
      acknowledgementMs: [],
      databaseMs: [],
    };
    this.lastError = null;
  }

  increment(name, amount = 1) {
    if (!(name in this.counters)) this.counters[name] = 0;
    this.counters[name] += Number(amount) || 0;
    return this.counters[name];
  }

  gauge(name, value) {
    this.gauges[name] = Math.max(0, Number(value) || 0);
    return this.gauges[name];
  }

  observe(name, value) {
    const sample = Math.max(0, Number(value) || 0);
    const bucket = this.samples[name] || (this.samples[name] = []);
    bucket.push(sample);
    if (bucket.length > this.maximumSamples) bucket.splice(0, bucket.length - this.maximumSamples);
    return sample;
  }

  begin() {
    return performance.now();
  }

  endDatabase(startedAt) {
    this.increment('databaseOperations');
    return this.observe('databaseMs', performance.now() - startedAt);
  }

  endAcknowledgement(startedAt) {
    this.increment('acknowledgements');
    return this.observe('acknowledgementMs', performance.now() - startedAt);
  }

  error(error) {
    this.lastError = {
      code: error?.code || null,
      message: error?.message || String(error),
      at: Date.now(),
    };
    return this.lastError;
  }

  snapshot() {
    return Object.freeze({
      createdAt: this.createdAt,
      uptimeMs: Date.now() - this.createdAt,
      counters: { ...this.counters },
      gauges: { ...this.gauges },
      latency: {
        acknowledgementMs: summarize(this.samples.acknowledgementMs),
        databaseMs: summarize(this.samples.databaseMs),
      },
      lastError: this.lastError ? { ...this.lastError } : null,
      at: Date.now(),
    });
  }
}

function summarize(values = []) {
  if (!values.length) return { count: 0, average: 0, p95: 0, p99: 0, max: 0 };
  const sorted = values.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    count: sorted.length,
    average: sum / sorted.length,
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted[sorted.length - 1],
  };
}

function percentile(sorted, ratio) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))] || 0;
}
