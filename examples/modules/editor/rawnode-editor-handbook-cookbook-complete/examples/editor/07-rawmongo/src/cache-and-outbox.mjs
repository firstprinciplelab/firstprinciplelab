'use strict';

import { EventEmitter } from 'node:events';
import { EditorCacheRepository, EditorOutboxWorker } from 'rawnode/editor';
import { MemoryEditorOutboxRepository } from 'rawnode/editor/testing';

class MemoryCache {
  constructor() { this.values = new Map(); }
  async get(key) { return this.values.get(key); }
  async set(key, value) { this.values.set(key, value); return true; }
  async forget(key) { return this.values.delete(key); }
}
class EventBus extends EventEmitter {
  dispatch(event, payload) { return this.emit(event, payload); }
}

const cacheStore = new MemoryCache();
const cache = new EditorCacheRepository(cacheStore, { enabled: true, prefix: 'example:editor:' });
const context = { tenantId: 'tenant-a', workspaceId: 'docs' };
await cache.set({ id: 'cached-doc', version: 1, blocks: [] }, context);
const cached = await cache.get('cached-doc', context);
await cache.forget('cached-doc', context);

const outbox = new MemoryEditorOutboxRepository();
await outbox.enqueue({
  event: 'editor:document:updated',
  documentId: 'cached-doc',
  operationId: 'cache-op',
  tenantId: 'tenant-a',
  workspaceId: 'docs',
  payload: { version: 1 },
});
const events = new EventBus();
let received = 0;
events.on('editor:document:updated', () => { received += 1; });
const worker = new EditorOutboxWorker({ outbox, events, config: { batchSize: 10, pollIntervalMs: 1000, maxAttempts: 3 } });
worker.running = true;
const drained = await worker.drain();
await worker.close();
process.stdout.write(`${JSON.stringify({ cached, drained, received }, null, 2)}\n`);
