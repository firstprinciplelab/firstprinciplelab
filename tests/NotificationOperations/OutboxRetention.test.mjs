'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';
import MemoryNotificationRepository from '../../app/Notifications/Persistence/MemoryNotificationRepository.js';
import OutboxSourceRegistry from '../../app/Notifications/Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../../app/Notifications/Outbox/WorkflowOutboxSource.js';
import OperationsAuditRecord from '../../app/Notifications/Contracts/OperationsAuditRecord.js';
import OutboxRetentionService from '../../app/Notifications/Operations/OutboxRetentionService.js';

const NOW = Date.parse('2026-08-28T12:00:00.000Z');
const clock = { now: () => NOW };
const actor = { id: 'operator-1', organizationId: 'first-principle-lab' };

async function fixture() {
  const workflow = new MemoryWorkflowRepository();
  await workflow.appendOutbox({ id: 'delivered-old', event: 'x', status: 'delivered', deliveredAt: '2026-06-01T00:00:00.000Z', createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' });
  await workflow.appendOutbox({ id: 'delivered-new', event: 'x', status: 'delivered', deliveredAt: '2026-08-27T00:00:00.000Z', createdAt: '2026-08-27T00:00:00.000Z', updatedAt: '2026-08-27T00:00:00.000Z' });
  await workflow.appendOutbox({ id: 'dead-old', event: 'x', status: 'dead-letter', deadLetteredAt: '2025-01-01T00:00:00.000Z', createdAt: '2024-12-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' });
  const sources = new OutboxSourceRegistry();
  sources.register(new WorkflowOutboxSource({ id: 'workflow', repository: workflow }));
  const repository = new MemoryNotificationRepository();
  await repository.appendOperationsAudit(new OperationsAuditRecord({ id: 'audit-old', actorId: 'operator-0', organizationId: 'first-principle-lab', operation: 'old.operation', source: 'workflow', recordId: 'old-record', createdAt: '2024-01-01T00:00:00.000Z' }));
  return { workflow, sources, repository };
}

test('retention is dry-run by default and applied retention is audited', async () => {
  const { workflow, sources, repository } = await fixture();
  const service = new OutboxRetentionService({ sources, repository, clock, config: { deliveredDays: 30, deadLetterDays: 180, operationsAuditDays: 365, allowDeadLetterPurge: false, maxBatch: 100 } });
  const dry = await service.run(actor, { apply: false });
  assert.equal(dry.results[0].delivered.matched, 1);
  assert.equal(dry.results[0].delivered.deleted, 0);
  assert.equal((await workflow.listOutbox({ limit: 20 })).length, 3);

  const applied = await service.run(actor, { apply: true, reason: 'Old delivered notification transport records exceeded the approved retention period.' });
  assert.equal(applied.results[0].delivered.deleted, 1);
  assert.equal(applied.results[0].deadLetter.deleted, 0);
  assert.equal((await workflow.listOutbox({ limit: 20 })).length, 2);
  assert.ok(await workflow.getOutbox('dead-old'));
  const audits = await repository.listOperationsAudit({ limit: 20 });
  assert.equal(audits.some((entry) => entry.operation === 'outbox.retention'), true);
  assert.equal(audits.some((entry) => entry.id === 'audit-old'), false);
});
