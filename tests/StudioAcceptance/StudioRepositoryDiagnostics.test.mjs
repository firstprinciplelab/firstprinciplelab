import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryStudioRepository from '../../app/Studio/Persistence/MemoryStudioRepository.js';

test('Studio repository diagnostics and idempotent audit/outbox preserve counts', async () => {
  const repository = new MemoryStudioRepository();
  await repository.createEngagement({ id: 'eng-1', organizationId: 'fpl', clientOrganizationId: 'c', version: 1 });
  await repository.appendAudit({ id: 'audit-1', engagementId: 'eng-1', at: '1' });
  await repository.appendAudit({ id: 'audit-1', engagementId: 'eng-1', at: '1' });
  await repository.appendOutbox({ id: 'outbox-1', aggregateId: 'eng-1', createdAt: '1' });
  await repository.appendOutbox({ id: 'outbox-1', aggregateId: 'eng-1', createdAt: '1' });
  const diagnostics = await repository.diagnostics();
  assert.equal(diagnostics.engagements, 1);
  assert.equal(diagnostics.audit, 1);
  assert.equal(diagnostics.outbox, 1);
});
