import test from 'node:test';
import assert from 'node:assert/strict';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';
import FileOutboxOperationsService from '../../app/Files/Operations/FileOutboxOperationsService.js';

test('dead-letter replay requires current version, records reason, and appends operations audit', async () => {
  let time = Date.parse('2026-08-30T00:00:00.000Z');
  const repository = new MemoryFileRepository({ clock: () => new Date(time) });
  const iso = new Date(time).toISOString();
  await repository.appendOutbox({ id: 'dead-1', event: 'FileProcessVersion', status: 'PENDING', attempts: 0, fence: 0, createdAt: iso, updatedAt: iso, nextAttemptAt: iso, payload: { versionId: 'v1' } });
  const [claimed] = await repository.claimOutbox({ owner: 'worker', limit: 1, leaseMs: 1000, now: new Date(time) });
  time += 100;
  const dead = await repository.deadLetterOutbox('dead-1', 'worker', claimed.fence, new Error('scan unavailable'), new Date(time));
  const service = new FileOutboxOperationsService({ repository, identity: { requireRecentAuthentication: async () => true } });
  time += 100;
  const replayed = await service.replay({ id: dead.id, expectedUpdatedAt: dead.updatedAt, reason: 'Reprocess after scanner service health was independently restored.' }, { id: 'operator', organizationId: 'fpl-main' });
  assert.equal(replayed.status, 'RETRY');
  assert.equal(replayed.replayCount, 1);
  assert.equal((await repository.listOperationsAudit()).length, 1);
  await assert.rejects(service.replay({ id: dead.id, expectedUpdatedAt: dead.updatedAt, reason: 'This replay uses an obsolete updated-at authority and must fail.' }, { id: 'operator', organizationId: 'fpl-main' }));
});
