'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryWorkflowRepository from '../../app/Workflow/Persistence/MemoryWorkflowRepository.js';

test('workflow outbox claims are fenced and stale owners cannot complete', async () => {
  const repository = new MemoryWorkflowRepository();
  await repository.appendOutbox({ id: 'outbox-1', event: 'workflow:task-created', status: 'pending', attempts: 0, createdAt: '2026-08-28T00:00:00.000Z' });
  const [first] = await repository.claimOutbox({ owner: 'worker-a', now: '2026-08-28T00:00:01.000Z', leaseMs: 1_000 });
  assert.equal(first.fence, 1);
  const [second] = await repository.claimOutbox({ owner: 'worker-b', now: '2026-08-28T00:00:03.000Z', leaseMs: 1_000 });
  assert.equal(second.fence, 2);
  await assert.rejects(
    repository.completeOutbox('outbox-1', { owner: 'worker-a', fence: 1, deliveredAt: '2026-08-28T00:00:03.100Z' }),
    (error) => error.code === 'WORKFLOW_OUTBOX_LEASE_LOST',
  );
  const completed = await repository.completeOutbox('outbox-1', { owner: 'worker-b', fence: 2, deliveredAt: '2026-08-28T00:00:03.100Z' });
  assert.equal(completed.status, 'delivered');
});
