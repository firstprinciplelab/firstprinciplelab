'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawEditorState } from '../../resources/assets/js/editor/RawEditorState.js';
import { OfflineOperationQueue } from '../../resources/assets/js/editor/transport/OfflineOperationQueue.js';
import {
  createClientId,
  updateBlockOperation,
  insertBlockOperation,
  applyClientOperation,
} from '../../resources/assets/js/editor/operations.js';

function document(version = 0) {
  return {
    id: 'client-doc',
    type: 'document',
    schemaVersion: 1,
    version,
    title: 'Client',
    meta: {},
    blocks: [{ id: 'p1', type: 'paragraph', children: [{ text: 'initial' }] }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test('state coalesces unsent block edits without losing the original operation identity', () => {
  const state = new RawEditorState(document());
  const first = state.enqueue(updateBlockOperation(state.get(), 'p1', { children: [{ text: 'first' }] }), {
    coalesceKey: 'block:p1:text',
  });
  const second = state.enqueue(updateBlockOperation(state.get(), 'p1', { children: [{ text: 'second' }] }), {
    coalesceKey: 'block:p1:text',
  });

  assert.equal(first.id, second.id);
  assert.equal(state.pendingOperations().length, 1);
  assert.equal(state.get().blocks[0].children[0].text, 'second');
  assert.equal(state.get().version, 1);
});

test('acknowledging one operation rebases later pending operations over the committed server document', () => {
  const state = new RawEditorState(document());
  const first = state.enqueue(updateBlockOperation(state.get(), 'p1', { children: [{ text: 'saved' }] }));
  const insertedBlock = { id: 'p2', type: 'paragraph', children: [{ text: 'pending' }] };
  const second = state.enqueue(insertBlockOperation(state.get(), 1, insertedBlock));

  const committed = applyClientOperation(document(), first, 1);
  state.acknowledge(first.id, { document: committed, operation: first, version: 1 });

  assert.equal(state.getBase().version, 1);
  assert.equal(state.pendingOperations().length, 1);
  assert.equal(state.pendingOperations()[0].id, second.id);
  assert.equal(state.pendingOperations()[0].baseVersion, 1);
  assert.equal(state.get().version, 2);
  assert.equal(state.get().blocks[1].id, 'p2');
});

test('remote operations rebase local pending edits and detect replay gaps', () => {
  const state = new RawEditorState(document());
  state.enqueue(insertBlockOperation(state.get(), 1, {
    id: 'local', type: 'paragraph', children: [{ text: 'local' }],
  }));

  const remote = {
    id: 'remote-op', type: 'update_block', documentId: 'client-doc', blockId: 'p1', baseVersion: 0,
    patch: { children: [{ text: 'remote' }] },
  };
  const result = state.applyRemote(remote, 1);
  assert.equal(result.applied, true);
  assert.equal(state.getBase().blocks[0].children[0].text, 'remote');
  assert.equal(state.get().blocks[1].id, 'local');
  assert.equal(state.pendingOperations()[0].baseVersion, 1);

  const gap = state.applyRemote({ ...remote, id: 'future-op' }, 4);
  assert.equal(gap.gap, true);
  assert.equal(gap.expected, 2);
  assert.equal(gap.received, 4);
});

test('undo and redo produce new durable operations instead of mutating history in place', () => {
  const state = new RawEditorState(document());
  state.enqueue(updateBlockOperation(state.get(), 'p1', { children: [{ text: 'edited' }] }));
  const undo = state.createUndoOperation();
  assert.equal(undo.type, 'update_block');
  assert.notEqual(undo.id, state.pendingOperations()[0].id);
  assert.equal(undo.patch.children[0].text, 'initial');

  const redo = state.createRedoOperation();
  assert.equal(redo.type, 'update_block');
  assert.equal(redo.patch.children[0].text, 'edited');
});

test('offline queue is bounded, persistent, coalescing and version-rebasable', async () => {
  const storage = new MemoryStorage();
  const queue = new OfflineOperationQueue({
    storage,
    storageKey: 'test',
    maxOperations: 3,
    maxBytes: 64 * 1024,
    persist: true,
  });

  const first = updateBlockOperation(document(), 'p1', { children: [{ text: 'one' }] });
  const second = updateBlockOperation(document(), 'p1', { children: [{ text: 'two' }] });
  const entry = queue.enqueue(first, { coalesceKey: 'p1' });
  const coalesced = queue.enqueue(second, { coalesceKey: 'p1' });
  assert.equal(entry.id, coalesced.id);
  assert.equal(queue.length, 1);
  assert.equal(queue.list()[0].patch.children[0].text, 'two');

  queue.enqueue({ id: createClientId('op'), type: 'set_title', documentId: 'client-doc', baseVersion: 1, title: 'T' });
  queue.rebase(5, 'client-doc');
  assert.deepEqual(queue.list().map((operation) => operation.baseVersion), [5, 6]);
  queue.persistNow();

  const restored = new OfflineOperationQueue({ storage, storageKey: 'test', maxOperations: 3, maxBytes: 64 * 1024, persist: true });
  assert.equal(restored.length, 2);
  assert.deepEqual(restored.list().map((operation) => operation.baseVersion), [5, 6]);
});

test('offline queue rejects overflow without silently dropping mutation packets', () => {
  const queue = new OfflineOperationQueue({ storage: new MemoryStorage(), persist: false, maxOperations: 1, maxBytes: 64 * 1024 });
  queue.enqueue({ id: 'a', type: 'set_title', title: 'A' });
  assert.throws(() => queue.enqueue({ id: 'b', type: 'set_title', title: 'B' }), (error) => error.code === 'EDITOR_CLIENT_QUEUE_FULL');
  assert.equal(queue.length, 1);
  assert.equal(queue.list()[0].id, 'a');
});
