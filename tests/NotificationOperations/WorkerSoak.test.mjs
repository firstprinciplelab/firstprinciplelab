'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxWorker from '../../app/Notifications/Outbox/OutboxWorker.js';

// Bounded package-level soak. Deployment acceptance should run the larger CLI soak.
test('worker drains a sustained bounded workload while keeping histogram memory bounded', async () => {
  const repository = new MemoryWorkflowRepository();
  const health = new MemoryNotificationRepository();
  const count = 500;
  const now = new Date().toISOString();
  for (let index = 0; index < count; index++) await repository.appendOutbox({
    id: `soak-${index}`, event: 'workflow:task-created', status: 'pending', attempts: 0, fence: 0,
    payload: { organizationId: 'first-principle-lab' }, createdAt: now, updatedAt: now, nextAttemptAt: now,
  });
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository }));
  const worker = new OutboxWorker({
    owner: 'soak-worker', sources, healthRepository: health,
    delivery: { async handle() { return { status: 'DELIVERED' }; } },
    config: { batchSize: 100, concurrency: 16, leaseMs: 30_000, heartbeatMs: 0, health: { enabled: false }, retry: { jitter: 0 } },
  });
  const result = await worker.drain({ maxBatches: 20 });
  const diagnostics = await repository.outboxDiagnostics();
  assert.equal(diagnostics.states.delivered, count);
  assert.equal(result.metrics.delivered, count);
  assert.equal(result.metrics.processingLatency.count, count);
  assert.ok(result.metrics.processingLatency.buckets.length <= 20);
  assert.ok(result.metrics.endToEndLatency.buckets.length <= 20);
});
