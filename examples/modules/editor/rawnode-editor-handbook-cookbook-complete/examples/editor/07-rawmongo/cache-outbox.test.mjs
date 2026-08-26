'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { EditorCacheRepository, EditorOutboxWorker } from 'rawnode/editor';
import { MemoryEditorOutboxRepository } from 'rawnode/editor/testing';

test('cache keys are scoped and outbox events publish exactly once', async () => {
  const store = new Map();
  const cache = new EditorCacheRepository({
    get: async (key) => store.get(key),
    set: async (key, value) => { store.set(key, value); },
    forget: async (key) => store.delete(key),
  });
  const context = { tenantId: 'tenant-a', workspaceId: 'docs' };
  await cache.set({ id: 'doc', blocks: [] }, context);
  assert.equal((await cache.get('doc', context)).hit, true);
  assert.equal((await cache.get('doc', { tenantId: 'tenant-b', workspaceId: 'docs' })).hit, false);

  const outbox = new MemoryEditorOutboxRepository();
  await outbox.enqueue({ event: 'editor:test', documentId: 'doc', operationId: 'op', payload: { ok: true } });
  const events = new EventEmitter();
  events.dispatch = events.emit.bind(events);
  let received = 0;
  events.on('editor:test', () => { received += 1; });
  const worker = new EditorOutboxWorker({ outbox, events, config: { batchSize: 10 } });
  worker.running = true;
  assert.equal((await worker.drain()).processed, 1);
  assert.equal((await worker.drain()).processed, 0);
  assert.equal(received, 1);
  await worker.close();
});
