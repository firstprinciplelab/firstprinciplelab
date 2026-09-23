import test from 'node:test';
import assert from 'node:assert/strict';
import { finished } from 'node:stream/promises';
import MemoryFileRepository from '../../app/Files/Persistence/MemoryFileRepository.js';
import MemoryFileStore from '../../app/Files/Storage/MemoryFileStore.js';
import StorageInventory from '../../app/Files/Operations/StorageInventory.js';
import StorageReconciler from '../../app/Files/Operations/StorageReconciler.js';

async function put(store, versionId, bytes, promoteKey = null) {
  const handle = await store.beginQuarantineWrite(versionId);
  handle.stream.end(Buffer.from(bytes));
  await finished(handle.stream);
  const committed = await store.commitQuarantine(handle);
  if (promoteKey) await store.promote(committed.quarantineKey, promoteKey);
  return committed;
}

test('storage inventory detects broken and orphaned authority with a stable fingerprint', async () => {
  const repository = new MemoryFileRepository();
  const store = new MemoryFileStore();
  await repository.createVersion({ id: 'v-missing', assetId: 'a', state: 'CLIENT_AVAILABLE', bytes: 4, storageKey: 'missing.bin' });
  await put(store, 'orphan', 'orphan bytes', 'orphan.bin');
  const inventory = new StorageInventory({ repository, store });
  const first = await inventory.inspect();
  const second = await inventory.inspect();
  assert.equal(first.counts.missingStored, 1);
  assert.equal(first.counts.orphanStored, 1);
  assert.equal(first.fingerprint, second.fingerprint);
  const report = await new StorageReconciler({ repository, store, inventory }).inspect();
  assert.equal(report.status, 'UNHEALTHY');
});

test('quarantine cleanup is inventory-fingerprint bound and audited', async () => {
  let tick = Date.parse('2026-08-30T00:00:00.000Z');
  const repository = new MemoryFileRepository({ clock: () => new Date(tick) });
  const store = new MemoryFileStore();
  await put(store, 'orphan-quarantine', 'temporary');
  const inventory = new StorageInventory({ repository, store });
  const reconciler = new StorageReconciler({ repository, store, inventory, quarantineMaxAgeMs: 0 });
  const report = await reconciler.inspect();
  const plan = await reconciler.planQuarantineCleanup({ inventory: report.inventory, now: Date.now() + 1000, olderThanMs: 0 });
  assert.equal(plan.candidates.length, 1);
  tick += 1000;
  const result = await reconciler.applyQuarantineCleanup(
    plan,
    { id: 'operator', organizationId: 'fpl-main' },
    'Approved after metadata and backup reconciliation review.',
  );
  assert.equal(result.deleted.length, 1);
  assert.equal((await repository.listOperationsAudit()).length, 1);
});
