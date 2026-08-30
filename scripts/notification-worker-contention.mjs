#!/usr/bin/env node
'use strict';

import MemoryWorkflowRepository from '../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxWorker from '../app/Notifications/Outbox/OutboxWorker.js';

const count = Math.max(1, Math.min(100_000, Number(arg('--messages', 1_000)) || 1_000));
const repository = new MemoryWorkflowRepository();
const health = new MemoryNotificationRepository();
const createdAt = new Date().toISOString();
for (let index = 0; index < count; index++) await repository.appendOutbox({
  id: `contention-${index}`, event: 'workflow:task-created', aggregateType: 'workflow-task', aggregateId: `task-${index}`,
  payload: { organizationId: 'first-principle-lab' }, status: 'pending', attempts: 0, fence: 0,
  nextAttemptAt: createdAt, createdAt, updatedAt: createdAt,
});
const delivered = new Set();
function createWorker(owner) {
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow-contention', repository }));
  return new OutboxWorker({
    owner, sources, healthRepository: health,
    delivery: { async handle(message) { if (delivered.has(message.sourceRecordId)) throw new Error('duplicate-delivery'); delivered.add(message.sourceRecordId); return { status: 'DELIVERED' }; } },
    config: { batchSize: 50, concurrency: 8, leaseMs: 30_000, heartbeatMs: 0, health: { enabled: false }, retry: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 10, jitter: 0 } },
  });
}
const first = createWorker('contention-worker-a');
const second = createWorker('contention-worker-b');
await Promise.all([first.drain({ maxBatches: 100_000 }), second.drain({ maxBatches: 100_000 })]);
const diagnostics = await repository.outboxDiagnostics();
const output = { messages: count, uniqueDelivered: delivered.size, diagnostics, workers: [await first.diagnostics(), await second.diagnostics()] };
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
if (delivered.size !== count || Number(diagnostics.states.delivered || 0) !== count) process.exitCode = 1;

function arg(name, fallback) { const index = process.argv.indexOf(name); return index === -1 ? fallback : process.argv[index + 1]; }
