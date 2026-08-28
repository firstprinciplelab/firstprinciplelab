'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import OutboxWorker from '../../app/Notifications/Outbox/OutboxWorker.js';
import { NotificationDeliveryError } from '../../app/Notifications/Errors/NotificationErrors.js';

test('worker retries transient failures and dead-letters after exhaustion', async () => {
  let current = Date.parse('2026-08-28T00:00:00.000Z');
  const clock = { now: () => current };
  const repository = new MemoryWorkflowRepository();
  await repository.appendOutbox({ id: 'outbox-1', event: 'workflow:task-created', status: 'pending', attempts: 0, createdAt: new Date(current).toISOString() });
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository, leaseMs: 1_000 }));
  const delivery = { async handle() { throw new NotificationDeliveryError('temporary failure', { retryable: true }); } };
  const worker = new OutboxWorker({ sources, delivery, owner: 'worker-1', clock, config: { batchSize: 1, concurrency: 1, leaseMs: 1_000, heartbeatMs: 0, retry: { maxAttempts: 2, baseDelayMs: 10, maxDelayMs: 10, jitter: 0 } } });
  const first = await worker.runOnce();
  assert.equal(first.results[0].status, 'RETRY');
  current += 20;
  const second = await worker.runOnce();
  assert.equal(second.results[0].status, 'DEAD_LETTER');
  const [record] = await repository.listOutbox();
  assert.equal(record.status, 'dead-letter');
  assert.equal(record.attempts, 2);
});
