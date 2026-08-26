'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoConfigurationError } from '../../errors.js';
import { RawMongoFlightRecorder } from '../../observability/flight-recorder.js';
import { RawMongoMetrics } from '../../observability/metrics.js';
import { rawMongoHealth } from '../../observability/health.js';
import { RawMongoSpanStatus, RawMongoTracer } from '../../observability/tracing.js';

test('metrics cardinality remains hard-bounded while coalescing excess label values', () => {
  const metrics = new RawMongoMetrics({
    maxInstruments: 4,
    maxSeries: 2,
    maxSeriesPerInstrument: 2,
    cardinalityPolicy: 'coalesce',
  });

  for (let index = 0; index < 100; index++) {
    assert.equal(metrics.increment('tenant_queries_total', 1, { tenant: `tenant-${index}` }), true);
  }

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.cardinality.series, 2);
  assert.ok(snapshot.cardinality.coalescedSeries >= 99);
  assert.equal(snapshot.counters.reduce((sum, item) => sum + item.value, 0), 100);
  assert.ok(snapshot.counters.some((item) => item.labels.overflow === 'true'));
});

test('strict metric cardinality reports configuration failures instead of allocating beyond limits', () => {
  const metrics = new RawMongoMetrics({ maxSeries: 1, maxSeriesPerInstrument: 1, cardinalityPolicy: 'error' });
  assert.equal(metrics.increment('requests_total', 1, { route: 'one' }), true);
  assert.throws(
    () => metrics.increment('requests_total', 1, { route: 'two' }),
    (error) => error instanceof RawMongoConfigurationError && error.code === 'RAWMONGO_METRICS_CARDINALITY_LIMIT',
  );
  assert.equal(metrics.snapshot().cardinality.series, 1);
});

test('flight recorder is byte/item bounded and redacts sensitive values before retention', () => {
  const recorder = new RawMongoFlightRecorder({ maxItems: 3, maxBytes: 2048 });
  recorder.record('operation', { operationId: 1, password: 'never-retain-me' });
  recorder.record('operation', { operationId: 2, nested: { accessToken: 'also-secret' } });
  recorder.record('operation', { operationId: 3 });
  recorder.record('operation', { operationId: 4 });

  const snapshot = recorder.snapshot({ includeEntries: true });
  assert.equal(snapshot.length, 3);
  assert.ok(snapshot.bytes <= snapshot.maxBytes);
  assert.equal(snapshot.dropped, 1);
  assert.deepEqual(snapshot.entries.map((entry) => entry.payload.operationId), [2, 3, 4]);
  assert.equal(snapshot.entries[0].payload.nested.accessToken, '[redacted]');
});

test('tracer retains a bounded span history and isolates asynchronous exporter failures', async () => {
  const exported = [];
  const tracer = new RawMongoTracer({
    maxFinished: 2,
    exporters: [
      (span) => exported.push(span.name),
      async () => { throw new Error('exporter unavailable'); },
    ],
  });

  tracer.startSpan('one').end();
  await tracer.withSpan('two', async (span) => span.addEvent('work'));
  await assert.rejects(
    tracer.withSpan('three', async () => { throw Object.assign(new Error('failed'), { code: 'FAIL' }); }),
    /failed/,
  );
  await new Promise((resolve) => setImmediate(resolve));

  const snapshot = tracer.snapshot();
  assert.deepEqual(snapshot.spans.map((span) => span.name), ['two', 'three']);
  assert.equal(snapshot.spans.at(-1).status, RawMongoSpanStatus.ERROR);
  assert.deepEqual(exported, ['one', 'two', 'three']);
});

test('health separates liveness, readiness, deep checks, and degraded pool state', async () => {
  const topology = {
    state: 'ready',
    description: { toJSON: () => ({ type: 'ReplicaSetWithPrimary', compatible: true }) },
    servers: new Map(),
    async selectServer() { return { address: 'db.internal:27017' }; },
  };
  const client = {
    _closing: false,
    _openCursors: new Set(),
    options: {},
    s: {
      connected: true,
      topology,
      defaultDb: 'application',
      pool: {
        snapshot: () => ({ available: 0, inUse: 10, connecting: 0, pending: 2, maxPoolSize: 10 }),
      },
    },
    capabilities: () => ({ sessions: true }),
    async executeCommand() { return { ok: 1 }; },
  };

  const report = await rawMongoHealth(client, { timeoutMS: 100 });
  assert.equal(report.liveness.ok, true);
  assert.equal(report.readiness.ok, true);
  assert.equal(report.deep.ok, true);
  assert.equal(report.ok, true);
  assert.equal(report.status, 'degraded');
  assert.ok(report.degradationReasons.includes('pool-saturated'));
  assert.ok(report.degradationReasons.includes('pool-waiters'));
});
