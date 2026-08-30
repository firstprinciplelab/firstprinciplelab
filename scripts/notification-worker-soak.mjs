#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import MemoryWorkflowRepository from '../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OutboxWorker from '../app/Notifications/Outbox/OutboxWorker.js';

const count = Math.max(1, Math.min(1_000_000, Number(arg('--messages', 10_000)) || 10_000));
const concurrency = Math.max(1, Math.min(256, Number(arg('--concurrency', 16)) || 16));
const repository = new MemoryWorkflowRepository();
const health = new MemoryNotificationRepository();
const createdAt = new Date().toISOString();
for (let index = 0; index < count; index++) {
  await repository.appendOutbox({
    id: `soak-${index}`,
    event: 'workflow:task-created',
    aggregateType: 'workflow-task',
    aggregateId: `task-${index}`,
    instanceId: null,
    payload: { organizationId: 'first-principle-lab', role: 'publication.technical-reviewer' },
    status: 'pending',
    attempts: 0,
    fence: 0,
    nextAttemptAt: createdAt,
    createdAt,
    updatedAt: createdAt,
  });
}
const sources = new OutboxSourceRegistry();
sources.register(new WorkflowOutboxSource({ id: 'workflow-soak', repository }));
let delivered = 0;
const worker = new OutboxWorker({
  sources,
  healthRepository: health,
  delivery: { async handle() { delivered++; return { status: 'DELIVERED' }; } },
  config: { batchSize: 250, concurrency, leaseMs: 30_000, heartbeatMs: 0, health: { enabled: false }, retry: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 10, jitter: 0 } },
});
const started = performance.now();
const result = await worker.drain({ maxBatches: Math.ceil(count / 250) + 5 });
const elapsedMs = performance.now() - started;
const output = {
  messages: count,
  delivered,
  elapsedMs,
  messagesPerSecond: delivered / (elapsedMs / 1_000),
  batches: result.batches,
  metrics: result.metrics,
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
if (delivered !== count) process.exitCode = 1;

function arg(name, fallback) { const index = process.argv.indexOf(name); return index === -1 ? fallback : process.argv[index + 1]; }
