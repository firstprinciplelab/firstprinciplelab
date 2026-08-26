'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorEngine } from '../../src/editor/core/EditorEngine.js';
import { createDefaultEditorSchema } from '../../src/editor/core/Schema.js';
import { createEditorConfig } from '../../src/editor/config/EditorConfig.js';
import { MemoryEditorRepository } from '../../src/editor/testing/MemoryEditorRepository.js';
import { MemoryEditorHistoryRepository } from '../../src/editor/testing/MemoryEditorHistoryRepository.js';
import { MemoryEditorOutboxRepository } from '../../src/editor/testing/MemoryEditorOutboxRepository.js';

function createEngine(overrides = {}) {
  const config = createEditorConfig({
    profile: 'testing',
    cache: { enabled: false },
    outbox: { enabled: true, worker: false },
    revisions: { enabled: true, snapshotEvery: 2 },
    ...overrides.config,
  });
  const schema = createDefaultEditorSchema({
    version: config.schema.version,
    security: config.security,
    limits: config.security.limits,
  });
  const repository = overrides.repository || new MemoryEditorRepository({ latencyMs: overrides.latencyMs || 0 });
  const history = overrides.history || new MemoryEditorHistoryRepository();
  const outbox = overrides.outbox || new MemoryEditorOutboxRepository();
  const engine = new EditorEngine({ config, schema, repository, history, outbox, logger: { warn() {}, error() {}, info() {} } });
  return { engine, repository, history, outbox, config, schema };
}

async function seed(engine, id = 'doc') {
  return engine.create({
    id,
    title: 'Concurrency',
    blocks: [{ id: 'p1', type: 'paragraph', children: [{ text: 'initial' }] }],
  });
}

test('compare-and-swap prevents lost updates when many writers share one base version', async () => {
  const { engine } = createEngine({ latencyMs: 1 });
  await seed(engine, 'cas-doc');

  const results = await Promise.allSettled(Array.from({ length: 50 }, (_, index) => engine.apply('cas-doc', {
    id: `cas-op-${index}`,
    type: 'update_block',
    blockId: 'p1',
    baseVersion: 0,
    patch: { children: [{ text: `writer-${index}` }] },
  })));

  const fulfilled = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 49);
  assert.ok(rejected.every((result) => result.reason?.code === 'EDITOR_VERSION_CONFLICT'));

  const document = await engine.get('cas-doc', { bypassCache: true });
  assert.equal(document.version, 1);
  assert.match(document.blocks[0].children[0].text, /^writer-/);
});

test('same operation id is exactly-once and every retry receives the committed result', async () => {
  const { engine, history, outbox } = createEngine({ latencyMs: 1 });
  await seed(engine, 'idempotent-doc');
  const operation = {
    id: 'same-operation-id',
    type: 'update_block',
    blockId: 'p1',
    baseVersion: 0,
    patch: { children: [{ text: 'committed once' }] },
  };

  const results = await Promise.all(Array.from({ length: 25 }, () => engine.apply('idempotent-doc', operation)));
  assert.equal(results.filter((result) => result.duplicate === false).length, 1);
  assert.equal(results.filter((result) => result.duplicate === true).length, 24);
  assert.ok(results.every((result) => result.document.version === 1));

  const records = await history.listOperations('idempotent-doc', { limit: 100 });
  assert.equal(records.length, 1);
  assert.equal(records[0].operationId, operation.id);
  assert.equal(records[0].status, 'committed');
  assert.equal(outbox.events.size, 1);
});

test('trusted request actor overrides a spoofed client actor in the audit ledger', async () => {
  const { engine, history } = createEngine();
  await seed(engine, 'actor-doc');
  await engine.apply('actor-doc', {
    id: 'actor-op',
    type: 'update_block',
    blockId: 'p1',
    baseVersion: 0,
    actorId: 'spoofed-client-actor',
    patch: { children: [{ text: 'trusted' }] },
  }, {
    actor: { id: 'trusted-user' },
    actorId: 'trusted-user',
  });

  const record = await history.findOperation('actor-op', { documentId: 'actor-doc' });
  assert.equal(record.actorId, 'trusted-user');
  assert.equal(record.operation.actorId, 'trusted-user');
  assert.equal(record.operation.clientActorId, 'spoofed-client-actor');
});

test('tenant and workspace scope permit the same document id without data leakage', async () => {
  const { engine } = createEngine({
    config: {
      security: {
        requireAuthentication: false,
        defaultAuthorization: 'allow',
        tenancy: { enabled: true, required: true },
      },
    },
  });

  await engine.create({ id: 'shared', title: 'Tenant A', blocks: [{ id: 'a', type: 'paragraph', children: [{ text: 'A' }] }] }, { tenantId: 'tenant-a', workspaceId: 'one' });
  await engine.create({ id: 'shared', title: 'Tenant B', blocks: [{ id: 'b', type: 'paragraph', children: [{ text: 'B' }] }] }, { tenantId: 'tenant-b', workspaceId: 'one' });

  const a = await engine.get('shared', { tenantId: 'tenant-a', workspaceId: 'one', bypassCache: true });
  const b = await engine.get('shared', { tenantId: 'tenant-b', workspaceId: 'one', bypassCache: true });
  assert.equal(a.title, 'Tenant A');
  assert.equal(b.title, 'Tenant B');
  assert.equal(a.blocks[0].children[0].text, 'A');
  assert.equal(b.blocks[0].children[0].text, 'B');
});

test('non-transaction fallback reports degraded post-commit persistence without undoing a successful CAS', async () => {
  class DegradedHistory extends MemoryEditorHistoryRepository {
    async completeOperation() { throw new Error('simulated history outage'); }
  }

  const { engine } = createEngine({ history: new DegradedHistory() });
  await seed(engine, 'degraded-doc');
  const result = await engine.apply('degraded-doc', {
    id: 'degraded-op', type: 'update_block', blockId: 'p1', baseVersion: 0,
    patch: { children: [{ text: 'durably committed document' }] },
  });

  assert.equal(result.document.version, 1);
  assert.ok(result.warnings.some((warning) => warning.code === 'EDITOR_POST_COMMIT_DEGRADED'));
  const document = await engine.get('degraded-doc', { bypassCache: true });
  assert.equal(document.blocks[0].children[0].text, 'durably committed document');
});

test('an expired operation lease is atomically claimed and resumed without creating a second ledger row', async () => {
  const { engine, history, outbox } = createEngine();
  await seed(engine, 'lease-doc');
  const operation = {
    id: 'lease-op',
    type: 'update_block',
    documentId: 'lease-doc',
    blockId: 'p1',
    baseVersion: 0,
    patch: { children: [{ text: 'resumed after worker loss' }] },
    timestamp: Date.now() - 60_000,
  };

  await history.reserveOperation({
    id: operation.id,
    operationId: operation.id,
    documentId: 'lease-doc',
    type: operation.type,
    baseVersion: 0,
    status: 'reserved',
    operation,
    leaseId: 'dead-worker',
    leaseExpiresAt: new Date(Date.now() - 5_000).toISOString(),
    createdAt: new Date(Date.now() - 60_000).toISOString(),
  }, { documentId: 'lease-doc' });

  const result = await engine.apply('lease-doc', operation);
  assert.equal(result.document.version, 1);
  assert.equal(result.recovered, true);
  assert.equal(result.duplicate, false);
  assert.equal(result.document.blocks[0].children[0].text, 'resumed after worker loss');

  const record = await history.findOperation(operation.id, { documentId: 'lease-doc' });
  assert.equal(record.status, 'committed');
  assert.equal(record.leaseId, null);
  assert.equal(record.leaseExpiresAt, null);
  assert.equal((await history.listOperations('lease-doc', { limit: 10 })).length, 1);
  assert.equal(outbox.events.size, 1);
});

test('a retry repairs history and outbox after the document CAS committed but the worker stopped before finalization', async () => {
  const { engine, repository, history, outbox, schema } = createEngine();
  const original = await seed(engine, 'recovery-doc');
  const operation = {
    id: 'recovery-op',
    type: 'set_title',
    documentId: 'recovery-doc',
    baseVersion: 0,
    title: 'Recovered title',
    timestamp: Date.now() - 30_000,
  };

  await history.reserveOperation({
    id: operation.id,
    operationId: operation.id,
    documentId: original.id,
    type: operation.type,
    baseVersion: original.version,
    status: 'reserved',
    operation,
    leaseId: 'crashed-worker',
    leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, { documentId: original.id });

  const { applyEditorOperationDetailed } = await import('../../src/editor/core/Operation.js');
  const committedByLostWorker = applyEditorOperationDetailed(original, operation, schema).document;
  const committed = await repository.compareAndSwap(committedByLostWorker, original.version, {
    documentId: original.id,
    operationId: operation.id,
  });
  assert.equal(committed.version, 1);
  assert.equal(outbox.events.size, 0);

  const result = await engine.apply(original.id, operation);
  assert.equal(result.document.version, 1);
  assert.equal(result.document.title, 'Recovered title');
  assert.equal(result.duplicate, true);
  assert.equal(result.recovered, true);

  const record = await history.findOperation(operation.id, { documentId: original.id });
  assert.equal(record.status, 'committed');
  assert.equal(record.version, 1);
  assert.equal(outbox.events.size, 1);

  const secondRetry = await engine.apply(original.id, operation);
  assert.equal(secondRetry.duplicate, true);
  assert.equal(secondRetry.document.version, 1);
  assert.equal(outbox.events.size, 1);
});

test('outbox identity is idempotent across recovery attempts', async () => {
  const outbox = new MemoryEditorOutboxRepository();
  const base = {
    event: 'editor:document:updated',
    tenantId: 'tenant-a',
    workspaceId: 'workspace-a',
    documentId: 'doc-a',
    operationId: 'op-a',
    payload: { version: 1 },
  };
  const first = await outbox.enqueue({ id: 'outbox-first', ...base });
  const duplicate = await outbox.enqueue({ id: 'outbox-second', ...base, payload: { version: 1, retry: true } });
  assert.equal(duplicate.id, first.id);
  assert.equal(outbox.events.size, 1);
});

test('reusing an operation id with a different mutation fails closed and never changes the committed document', async () => {
  const { engine } = createEngine();
  await seed(engine, 'collision-doc');
  await engine.apply('collision-doc', {
    id: 'collision-op', type: 'set_title', baseVersion: 0, title: 'First title',
  });

  await assert.rejects(
    engine.apply('collision-doc', {
      id: 'collision-op', type: 'set_title', baseVersion: 0, title: 'Injected title',
    }),
    (error) => error?.code === 'EDITOR_OPERATION_ID_REUSED',
  );

  const document = await engine.get('collision-doc', { bypassCache: true });
  assert.equal(document.version, 1);
  assert.equal(document.title, 'First title');
});
