import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryStudioRepository from '../../app/Studio/Persistence/MemoryStudioRepository.js';
import ClientPortalApplicationService from '../../app/Studio/Services/ClientPortalApplicationService.js';
import ClientPortalProjectionCompiler from '../../app/Studio/Runtime/ClientPortalProjectionCompiler.js';
import ClientIsolationGuard from '../../app/Studio/Security/ClientIsolationGuard.js';
import ClientActionPolicy from '../../app/Studio/Authorization/ClientActionPolicy.js';

function runtime(repository) {
  return {
    studioRepository: repository,
    clientProjectionCompiler: new ClientPortalProjectionCompiler(),
    clientIsolationGuard: new ClientIsolationGuard(),
    clientActionPolicy: new ClientActionPolicy(),
    config: { clientActionMaxBody: 10000, clientHistoryLimit: 250 },
  };
}

const actor = {
  id: 'client-user', authenticated: true, organizationId: 'client-a',
  roles: ['client.owner'], permissions: [],
};

test('client message is deterministic, audited once, and emitted without body leakage', async () => {
  const repository = new MemoryStudioRepository();
  await repository.createEngagement({
    id: 'eng-1', organizationId: 'fpl-main', clientOrganizationId: 'client-a',
    title: 'Engagement', summary: '', state: 'DISCOVERY', version: 1,
  });
  const service = new ClientPortalApplicationService(runtime(repository));
  const request = {
    title: 'Commissioning', body: 'private message body', expectedVersion: 1,
    idempotencyKey: 'client-message-idempotency-0001',
  };
  const first = await service.performAction('eng-1', 'message', request, actor);
  const second = await service.performAction('eng-1', 'message', request, actor);
  assert.equal(first.record.id, second.record.id);
  assert.equal(second.idempotent, true);
  assert.equal((await repository.listAudit('eng-1')).length, 1);
  const outbox = await repository.listOutbox({ aggregateId: 'eng-1' });
  assert.equal(outbox.length, 1);
  assert.doesNotMatch(JSON.stringify(outbox), /private message body/);
  await assert.rejects(service.performAction('eng-1', 'message', {
    ...request,
    idempotencyKey: 'client-message-idempotency-stale',
    expectedVersion: 2,
  }, actor));
});
