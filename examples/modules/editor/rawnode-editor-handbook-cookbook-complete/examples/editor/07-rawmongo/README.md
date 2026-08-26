# RawMongo Persistence, Migrations, Cache, and Outbox

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Configure exact RawMongo repository constructors, enterprise indexes, cache invalidation, outbox retries, and worker ownership.

## Level

Advanced. This directory covers Example 13–15 from the progressive ladder.

## Runtime

RawNode server.

## Prerequisites

RawMongo facade, migrations, Cache, Events.

## Exact file structure

```text
.env.example
20260714000000_upgrade_editor_enterprise.js
cache-outbox.mjs
cache-outbox.test.mjs
migrations.test.mjs
rawmongo-persistence.js
rawmongo-persistence.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/07-rawmongo/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=production
EDITOR_DATABASE=content
EDITOR_COLLECTION=editor_documents
EDITOR_OPERATIONS_COLLECTION=editor_operations
EDITOR_REVISIONS_COLLECTION=editor_revisions
EDITOR_OUTBOX_COLLECTION=editor_outbox
EDITOR_ATOMIC=true
EDITOR_TRANSACTION_FALLBACK=false
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
MONGO_REQUIRED=true
MONGO_READY_TIMEOUT_MS=15000
```

**File**: `examples/editor/07-rawmongo/20260714000000_upgrade_editor_enterprise.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { Schema } from '#rawmongo';

export default class UpgradeEditorEnterprise {
  async up() {
    await Schema.ensureCollection('editor_documents');
    await Schema.ensureCollection('editor_operations');
    await Schema.ensureCollection('editor_revisions');
    await Schema.ensureCollection('editor_outbox');
    await Schema.table('editor_documents', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, id: 1 }, { unique: true, name: 'editor_documents_unique_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, updated_at: -1 }, { name: 'editor_documents_updated_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, status: 1, updated_at: -1 }, { name: 'editor_documents_status_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, 'meta.slug': 1 }, { name: 'editor_documents_slug_scope', sparse: true });
      collection.index({ schema_version: 1 }, { name: 'editor_documents_schema_version' });
    }, { failFast: true });
    await Schema.table('editor_operations', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, operation_id: 1 }, { unique: true, name: 'editor_operations_unique_identity' });
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, version: 1 }, { name: 'editor_operations_replay' });
      collection.index({ tenant_id: 1, actor_id: 1, created_at: -1 }, { name: 'editor_operations_actor_audit' });
      collection.index({ status: 1, created_at: 1 }, { name: 'editor_operations_status' });
    }, { failFast: true });
    await Schema.table('editor_revisions', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, version: 1 }, { unique: true, name: 'editor_revisions_unique_version' });
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_revisions_timeline' });
      collection.index({ operation_id: 1 }, { name: 'editor_revisions_operation' });
    }, { failFast: true });
    await Schema.table('editor_outbox', (collection) => {
      collection.index({ status: 1, next_attempt_at: 1, created_at: 1 }, { name: 'editor_outbox_pending' });
      collection.index({ tenant_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_outbox_document' });
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, operation_id: 1, event: 1 }, { unique: true, name: 'editor_outbox_operation_event' });
    }, { failFast: true });
  }

  async down() {
    const indexes = {
      editor_documents: ['editor_documents_unique_scope', 'editor_documents_updated_scope', 'editor_documents_status_scope', 'editor_documents_slug_scope', 'editor_documents_schema_version'],
      editor_operations: ['editor_operations_unique_identity', 'editor_operations_replay', 'editor_operations_actor_audit', 'editor_operations_status'],
      editor_revisions: ['editor_revisions_unique_version', 'editor_revisions_timeline', 'editor_revisions_operation'],
      editor_outbox: ['editor_outbox_pending', 'editor_outbox_document', 'editor_outbox_operation_event'],
    };
    for (const [collection, names] of Object.entries(indexes)) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
```

**File**: `examples/editor/07-rawmongo/cache-outbox.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/07-rawmongo/cache-outbox.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/07-rawmongo/migrations.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./20260714000000_upgrade_editor_enterprise.js', import.meta.url), 'utf8');

test('enterprise migration defines the required collections and unique identities', () => {
  for (const name of ['editor_documents', 'editor_operations', 'editor_revisions', 'editor_outbox']) assert.match(source, new RegExp(name));
  assert.match(source, /editor_operations_unique_identity/);
  assert.match(source, /editor_revisions_unique_version/);
  assert.match(source, /editor_outbox_operation_event/);
});
```

**File**: `examples/editor/07-rawmongo/rawmongo-persistence.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  EditorEngine,
  EditorUnitOfWork,
  RawMongoEditorHistoryRepository,
  RawMongoEditorOutboxRepository,
  RawMongoEditorRepository,
  configureRawMongoRuntime,
  createDefaultEditorSchema,
  createEditorConfig,
} from 'rawnode/editor';
import { Mongo } from '#rawmongo';

export async function createPersistentEditor(app) {
  const rawMongo = app.resolve?.('rawmongo') || Mongo;
  configureRawMongoRuntime(rawMongo, { source: 'application', replace: true });
  const config = createEditorConfig({ profile: 'production' });
  const schema = createDefaultEditorSchema({
    compile: true,
    version: config.schema.version,
    security: config.security,
    limits: config.security.limits,
  });
  const repository = new RawMongoEditorRepository({
    collection: config.collection,
    database: config.database,
    recentOperationIds: config.persistence.recentOperationIds,
  });
  const history = new RawMongoEditorHistoryRepository({
    operationsCollection: config.operationsCollection,
    revisionsCollection: config.revisionsCollection,
    database: config.database,
  });
  const outbox = new RawMongoEditorOutboxRepository({
    collection: config.outboxCollection,
    database: config.database,
  });
  const unitOfWork = new EditorUnitOfWork({ repository, history, outbox, schema, config });
  const engine = new EditorEngine({ config, schema, repository, history, outbox, unitOfWork });
  return {
    engine,
    repository,
    history,
    outbox,
    async close() {
      await engine.close();
    },
  };
}
```

**File**: `examples/editor/07-rawmongo/rawmongo-persistence.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RawMongoEditorHistoryRepository,
  RawMongoEditorOutboxRepository,
  RawMongoEditorRepository,
} from 'rawnode/editor';

test('RawMongo repository constructors preserve configured collection contracts without connecting', () => {
  const documents = new RawMongoEditorRepository({ collection: 'editor_documents', database: 'content' });
  const history = new RawMongoEditorHistoryRepository({ operationsCollection: 'editor_operations', revisionsCollection: 'editor_revisions', database: 'content' });
  const outbox = new RawMongoEditorOutboxRepository({ collection: 'editor_outbox', database: 'content' });
  assert.equal(documents.collectionName, 'editor_documents');
  assert.equal(history.operationsCollection, 'editor_operations');
  assert.equal(history.revisionsCollection, 'editor_revisions');
  assert.equal(outbox.collectionName, 'editor_outbox');
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/07-rawmongo/cache-outbox.test.mjs
node --test examples/editor/07-rawmongo/migrations.test.mjs
node --test examples/editor/07-rawmongo/rawmongo-persistence.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

The engine performs compare-and-swap persistence, history/idempotency writes, cache invalidation, and durable outbox enqueueing in the configured unit of work.

## Failure behavior

RawMongo readiness or CAS failure is surfaced; outbox failures are retried and eventually marked dead.

## Cleanup

Close worker, repositories, and RawMongo through provider teardown.

## Production notes

Run one worker owner per shard or use a distributed leasing policy.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
