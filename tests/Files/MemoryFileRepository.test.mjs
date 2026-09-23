import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';

test('file repository enforces optimistic record versions and outbox fencing', async () => {
  const repository = new MemoryFileRepository();
  await repository.createAsset({ id: 'asset-1', version: 1, status: 'ACTIVE' });
  const updated = await repository.updateAsset('asset-1', 1, { status: 'REVIEW' });
  assert.equal(updated.version, 2);
  await assert.rejects(repository.updateAsset('asset-1', 1, { status: 'STALE' }));

  await repository.appendOutbox({
    id: 'outbox-1', status: 'PENDING', attempts: 0, fence: 0,
    nextAttemptAt: new Date(0).toISOString(), leaseExpiresAt: null,
    createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
  });
  const [claimed] = await repository.claimOutbox({ owner: 'worker-a', leaseMs: 5000 });
  assert.equal(claimed.fence, 1);
  await assert.rejects(repository.completeOutbox('outbox-1', 'worker-b', 1));
  const completed = await repository.completeOutbox('outbox-1', 'worker-a', 1);
  assert.equal(completed.status, 'DELIVERED');
});
