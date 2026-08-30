import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryStudioRepository from '../../app/Studio/Persistence/MemoryStudioRepository.js';

test('Memory Studio repository enforces optimistic engagement versions', async () => {
  const repository = new MemoryStudioRepository();
  await repository.createEngagement({
    id: 'eng-1',
    organizationId: 'fpl-main',
    clientOrganizationId: 'client-a',
    title: 'Test',
    version: 1,
  });
  const updated = await repository.updateEngagement('eng-1', 1, { state: 'DISCOVERY' });
  assert.equal(updated.version, 2);
  await assert.rejects(
    repository.updateEngagement('eng-1', 1, { state: 'REQUIREMENTS' }),
  );
});
