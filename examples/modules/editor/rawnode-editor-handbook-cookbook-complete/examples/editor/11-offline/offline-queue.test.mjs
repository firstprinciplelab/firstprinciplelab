'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { OfflineOperationQueue } from 'rawnode/editor/client';

class Storage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test('offline queue persists, restores, rebases, acknowledges, and enforces bounds', () => {
  const storage = new Storage();
  const queue = new OfflineOperationQueue({
    storage,
    storageKey: 'editor:offline:test',
    maxOperations: 2,
    maxBytes: 4096,
    overflow: 'reject',
  });
  queue.enqueue({ id: 'op-1', documentId: 'doc', type: 'set_title', baseVersion: 0, title: 'One' });
  queue.enqueue({ id: 'op-2', documentId: 'doc', type: 'set_meta', baseVersion: 1, meta: { saved: true } });
  queue.persistNow();

  const restored = new OfflineOperationQueue({
    storage,
    storageKey: 'editor:offline:test',
    maxOperations: 2,
    maxBytes: 4096,
    overflow: 'reject',
  });
  assert.equal(restored.list().length, 2);
  restored.rebase(7, 'doc');
  assert.equal(restored.get('op-1').operation.baseVersion, 7);
  restored.remove('op-1', 'acknowledged');
  assert.equal(restored.list().length, 1);
  restored.enqueue({ id: 'op-3', documentId: 'doc', type: 'set_title', baseVersion: 8, title: 'Three' });
  assert.throws(
    () => restored.enqueue({ id: 'op-4', documentId: 'doc', type: 'set_title', baseVersion: 9, title: 'Four' }),
    (error) => error?.code === 'EDITOR_CLIENT_QUEUE_FULL',
  );
  restored.clear('test-finished');
  assert.equal(restored.list().length, 0);
});
