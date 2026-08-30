'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxWorker from '../../app/Notifications/Outbox/OutboxWorker.js';

async function seed(repository, count) {
  const now = new Date().toISOString();
  for (let index = 0; index < count; index++) await repository.appendOutbox({
    id: `contended-${index}`,
    event: 'workflow:task-created',
    status: 'pending', attempts: 0, fence: 0,
    payload: { organizationId: 'first-principle-lab' },
    createdAt: now, updatedAt: now, nextAttemptAt: now,
  });
}

function createWorker(owner, repository, health, delivered) {
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository }));
  return new OutboxWorker({
    owner, sources, healthRepository: health,
    delivery: { async handle(message) {
      assert.equal(delivered.has(message.sourceRecordId), false, `duplicate delivery ${message.sourceRecordId}`);
      delivered.add(message.sourceRecordId);
      await Promise.resolve();
      return { status: 'DELIVERED' };
    } },
    config: { batchSize: 25, concurrency: 4, leaseMs: 30_000, heartbeatMs: 0, health: { enabled: false }, retry: { maxAttempts: 2, jitter: 0 } },
  });
}

test('multiple workers contend without duplicate claims or stale completions', async () => {
  const repository = new MemoryWorkflowRepository();
  const health = new MemoryNotificationRepository();
  const count = 200;
  await seed(repository, count);
  const delivered = new Set();
  const workers = [
    createWorker('worker-a', repository, health, delivered),
    createWorker('worker-b', repository, health, delivered),
    createWorker('worker-c', repository, health, delivered),
  ];

  await Promise.all(workers.map((worker) => worker.drain({ maxBatches: 100 })));
  const diagnostics = await repository.outboxDiagnostics();
  assert.equal(delivered.size, count);
  assert.equal(diagnostics.states.delivered, count);
  assert.equal(Number(diagnostics.states.processing || 0), 0);
  assert.equal(Number(diagnostics.states.pending || 0), 0);
});
