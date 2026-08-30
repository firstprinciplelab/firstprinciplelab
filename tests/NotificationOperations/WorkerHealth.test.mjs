'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkerHealthService from '../../app/Notifications/Operations/WorkerHealthService.js';
import LatencyHistogram from '../../app/Notifications/Operations/LatencyHistogram.js';

const NOW = Date.parse('2026-08-28T12:00:00.000Z');
const clock = { now: () => NOW };

function source(diagnostics) {
  return {
    id: diagnostics.id,
    async claim() { return []; },
    async diagnostics() { return { type: 'workflow', driver: 'memory', ...diagnostics }; },
  };
}

function worker(owner, heartbeatAt, state = 'running') {
  const latency = new LatencyHistogram([10, 50, 100]);
  latency.observe(20);
  return {
    owner,
    state,
    host: 'test-host',
    pid: 100,
    startedAt: '2026-08-28T11:00:00.000Z',
    heartbeatAt,
    expiresAt: '2026-08-28T13:00:00.000Z',
    metrics: { processingLatency: latency.snapshot(), endToEndLatency: latency.snapshot() },
  };
}

test('health service reports healthy when an active worker and bounded outboxes exist', async () => {
  const repository = new MemoryNotificationRepository();
  await repository.saveWorkerHeartbeat(worker('worker-a', '2026-08-28T11:59:50.000Z'));
  const sources = new OutboxSourceRegistry();
  sources.register(source({ id: 'workflow', total: 3, states: { pending: 2, delivered: 1 }, due: 2, expiredLeases: 0, oldestPendingAgeMs: 5_000 }));

  const service = new WorkerHealthService({ repository, sources, clock, config: { alerts: { workerStaleMs: 30_000, pendingWarning: 10 } } });
  const snapshot = await service.snapshot();
  assert.equal(snapshot.status, 'HEALTHY');
  assert.equal(snapshot.activeWorkers, 1);
  assert.equal(snapshot.staleWorkers, 0);
  assert.equal(snapshot.alerts.length, 0);
  assert.equal(snapshot.latency.processing.count, 1);
});

test('health service reports unhealthy for stale workers, stalled leases, and deep dead letters', async () => {
  const repository = new MemoryNotificationRepository();
  await repository.saveWorkerHeartbeat(worker('worker-stale', '2026-08-28T11:50:00.000Z'));
  const sources = new OutboxSourceRegistry();
  sources.register(source({
    id: 'workflow', total: 50,
    states: { pending: 20, retry: 5, 'dead-letter': 30 },
    due: 25, expiredLeases: 12, oldestPendingAgeMs: 20 * 60_000,
  }));

  const service = new WorkerHealthService({ repository, sources, clock, config: { alerts: {
    workerStaleMs: 30_000,
    pendingWarning: 10,
    pendingCritical: 20,
    pendingAgeWarningMs: 60_000,
    pendingAgeCriticalMs: 10 * 60_000,
    deadLetterWarning: 1,
    deadLetterCritical: 25,
    stalledWarning: 1,
    stalledCritical: 10,
  } } });
  const snapshot = await service.snapshot();
  assert.equal(snapshot.status, 'UNHEALTHY');
  assert.equal(snapshot.activeWorkers, 0);
  assert.equal(snapshot.staleWorkers, 1);
  assert.ok(snapshot.alerts.some((entry) => entry.code === 'NOTIFICATION_WORKER_STALE'));
  assert.ok(snapshot.alerts.some((entry) => entry.code === 'NOTIFICATION_OUTBOX_STALLED_LEASES' && entry.severity === 'critical'));
  assert.ok(snapshot.alerts.some((entry) => entry.code === 'NOTIFICATION_OUTBOX_DEAD_LETTERS' && entry.severity === 'critical'));
});
