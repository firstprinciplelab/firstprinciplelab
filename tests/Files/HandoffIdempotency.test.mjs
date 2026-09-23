import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';
import HandoffPackageService from '../../app/Studio/Artifacts/Services/HandoffPackageService.js';

test('handoff requests are deterministic for one engagement and idempotency key', async () => {
  const repository = new MemoryFileRepository();
  const service = new HandoffPackageService({
    repository,
    store: {},
    uploads: {},
    studio: {
      engagementService: {
        getEngagement: async () => ({
          id: 'eng-1', title: 'Engagement', organizationId: 'fpl-main',
          clientOrganizationId: 'client-a',
        }),
      },
    },
  });
  const actor = { id: 'operator', organizationId: 'fpl-main' };
  const first = await service.request('eng-1', { idempotencyKey: 'same-key' }, actor);
  const second = await service.request('eng-1', { idempotencyKey: 'same-key' }, actor);
  assert.equal(first.id, second.id);
  assert.equal((await repository.listHandoffs({ engagementId: 'eng-1' })).length, 1);
});
