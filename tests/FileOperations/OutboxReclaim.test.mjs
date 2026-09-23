import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';

test('expired processing leases are reclaimed and stale owners are fenced', async () => {
  const repository = new MemoryFileRepository();
  const createdAt = '2026-08-30T00:00:00.000Z';
  await repository.appendOutbox({ id: 'out-1', status: 'PENDING', attempts: 0, fence: 0, createdAt, updatedAt: createdAt, nextAttemptAt: createdAt });
  const first = await repository.claimOutbox({ owner: 'worker-a', limit: 1, leaseMs: 1000, now: new Date(createdAt) });
  const second = await repository.claimOutbox({ owner: 'worker-b', limit: 1, leaseMs: 1000, now: new Date('2026-08-30T00:00:02.000Z') });
  assert.equal(first[0].fence, 1);
  assert.equal(second[0].fence, 2);
  await assert.rejects(repository.completeOutbox('out-1', 'worker-a', 1));
  const completed = await repository.completeOutbox('out-1', 'worker-b', 2);
  assert.equal(completed.status, 'DELIVERED');
});
