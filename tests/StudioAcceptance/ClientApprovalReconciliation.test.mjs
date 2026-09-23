import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryStudioRepository from '../../app/Studio/Persistence/MemoryStudioRepository.js';
import ClientPortalApplicationService from '../../app/Studio/Services/ClientPortalApplicationService.js';
import ClientPortalProjectionCompiler from '../../app/Studio/Runtime/ClientPortalProjectionCompiler.js';
import ClientIsolationGuard from '../../app/Studio/Security/ClientIsolationGuard.js';
import ClientActionPolicy from '../../app/Studio/Authorization/ClientActionPolicy.js';

const actor = {
  id: 'client-user', authenticated: true, organizationId: 'client-a',
  roles: ['client.owner'], permissions: [],
};

test('approved client action advances the shared workflow and reconciles idempotently', async () => {
  const repository = new MemoryStudioRepository();
  await repository.createEngagement({
    id: 'eng-approval', organizationId: 'fpl-main', clientOrganizationId: 'client-a',
    title: 'Approval', summary: '', state: 'CLIENT_REVIEW', version: 1,
  });
  let transitions = 0;
  const runtime = {
    studioRepository: repository,
    clientProjectionCompiler: new ClientPortalProjectionCompiler(),
    clientIsolationGuard: new ClientIsolationGuard(),
    clientActionPolicy: new ClientActionPolicy(),
    config: { clientActionMaxBody: 10000, clientHistoryLimit: 250 },
    engagementService: {
      async transition(id, transition, command) {
        transitions += 1;
        assert.equal(transition, 'client_approve');
        const updated = await repository.updateEngagement(id, command.expectedVersion, {
          state: 'PRODUCTION_APPROVAL',
        });
        return { engagement: updated, workflow: { idempotencyKey: command.idempotencyKey } };
      },
    },
  };
  const service = new ClientPortalApplicationService(runtime);
  const request = {
    title: 'Approve delivery', body: 'Approved for production.', decision: 'APPROVED',
    expectedVersion: 1, idempotencyKey: 'client-approval-idempotency-0001',
  };
  const first = await service.performAction('eng-approval', 'approval', request, actor);
  const second = await service.performAction('eng-approval', 'approval', request, actor);
  assert.equal(first.engagement.state, 'PRODUCTION_APPROVAL');
  assert.equal(first.record.status, 'COMMITTED');
  assert.equal(second.record.id, first.record.id);
  assert.equal(second.idempotent, true);
  assert.equal(transitions, 1);
  assert.equal((await repository.listOutbox({ aggregateId: 'eng-approval' })).length, 1);
});
