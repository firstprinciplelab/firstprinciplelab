import test from 'node:test';
import assert from 'node:assert/strict';
import { SchemaManifest } from '../../migration/schema-manifest.js';
import { OnlineMigrationCoordinator, OnlineMigrationPhase } from '../../migration/online-migration.js';
import { DurableBackfillJob } from '../../migration/backfill-job.js';
import { QueryPlanAnalyzer } from '../../studio/analysis/QueryPlanAnalyzer.js';
import { MigrationSafetyClassifier } from '../../studio/migrations/MigrationSafetyClassifier.js';
import { MemoryRepository } from '../helpers/MemoryRepository.mjs';

test('schema manifests preserve compound-index order, sign canonically, and produce actionable diffs', () => {
  const base = SchemaManifest.compile({
    application: 'rawnode', database: 'app', collections: [{ name: 'users', indexes: [{ key: { tenant_id: 1, created_at: -1 }, options: { name: 'tenant_timeline' } }] }],
  });
  const reversed = SchemaManifest.compile({
    application: 'rawnode', database: 'app', collections: [{ name: 'users', indexes: [{ key: { created_at: -1, tenant_id: 1 }, options: { name: 'tenant_timeline' } }] }],
  });
  assert.notEqual(base.digest, reversed.digest);
  const signed = base.sign(new Uint8Array(32).fill(11), { keyId: 'schema-2026' });
  assert.equal(signed.verify(new Uint8Array(32).fill(11)), true);
  assert.equal(signed.verify(new Uint8Array(32).fill(12)), false);
  const diff = base.diff(reversed);
  assert.equal(diff.ok, false);
  assert.equal(diff.changes[0].type, 'rebuildIndex');
});

test('online migration phases are durable, idempotent, resumable, and fencing-aware', async () => {
  const repository = new MemoryRepository(['migration_id']);
  const completed = [];
  const lease = { owner: 'worker-a', fence: 4, assert() { return true; } };
  const coordinator = new OnlineMigrationCoordinator({ repository, lease, logger: { info() {} } });
  const definition = Object.fromEntries(['preflight', 'expand', 'backfill', 'verify', 'activate', 'contract', 'complete'].map((phase) => [phase, async () => { completed.push(phase); return { phase }; }]));
  definition.id = 'users-v2';
  const first = await coordinator.run(definition, {}, { until: 'backfill' });
  assert.equal(first.state, OnlineMigrationPhase.BACKFILLED);
  assert.deepEqual(completed, ['preflight', 'expand', 'backfill']);
  const resumed = await coordinator.run(definition, {}, { resume: true });
  assert.equal(resumed.state, OnlineMigrationPhase.COMPLETED);
  assert.deepEqual(completed, ['preflight', 'expand', 'backfill', 'verify', 'activate', 'contract', 'complete']);
  await coordinator.run(definition, {}, { resume: true });
  assert.equal(completed.length, 7);

  const stale = new OnlineMigrationCoordinator({ repository, lease: { owner: 'old', fence: 3, assert() {} }, logger: { info() {} } });
  await assert.rejects(stale.pause('users-v2', 'stale'), (error) => error.code === 'RAWMONGO_ONLINE_MIGRATION_FENCE_STALE');
});

test('durable backfill checkpoints every batch, adapts, resumes, and rejects stale fencing tokens', async () => {
  const repository = new MemoryRepository(['backfill_id']);
  const source = Array.from({ length: 12 }, (_, index) => ({ id: index + 1 }));
  const applied = [];
  const lease = { owner: 'worker-new', fence: 10, assert() {} };
  const job = new DurableBackfillJob({
    id: 'users-slug', repository, lease, batchSize: 3, minimumBatchSize: 1, maximumBatchSize: 5, targetBatchMS: 100,
    fetch: ({ checkpoint = 0, limit }) => ({ items: source.filter((item) => item.id > checkpoint).slice(0, limit), checkpoint: source.filter((item) => item.id > checkpoint).slice(0, limit).at(-1)?.id ?? checkpoint }),
    apply: async (items) => { applied.push(...items.map((item) => item.id)); return { processed: items.length, checkpoint: items.at(-1).id }; },
    verify: async (state) => ({ ok: state.processed === 12 }),
  });
  const result = await job.run();
  assert.equal(result.state, 'completed');
  assert.equal(result.processed, 12);
  assert.deepEqual(applied, source.map((item) => item.id));
  assert.equal((await job.inspect()).checkpoint, 12);
  const replay = await job.run();
  assert.equal(replay.processed, 12);
  assert.equal(applied.length, 12);

  const stale = new DurableBackfillJob({ id: 'users-slug', repository, lease: { owner: 'old', fence: 9, assert() {} }, fetch: async () => ({ items: [] }), apply: async () => ({}) });
  await assert.rejects(stale.pause('stale'), (error) => error.code === 'RAWMONGO_BACKFILL_FENCE_STALE');
});

test('structural explain analysis understands nested plans without regex scanning', () => {
  const explain = {
    queryPlanner: {
      winningPlan: { stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: 'tenant_status_created', keyPattern: { tenant_id: 1, status: 1, created_at: -1 } } },
      rejectedPlans: [{ stage: 'COLLSCAN' }],
    },
    executionStats: { nReturned: 10, totalDocsExamined: 12, totalKeysExamined: 12, executionTimeMillis: 4, executionStages: { stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: 'tenant_status_created' } } },
  };
  const analyzer = new QueryPlanAnalyzer();
  const good = analyzer.analyze(explain, { requireIndex: true, maxExaminedRatio: 10 });
  assert.equal(good.ok, true);
  assert.deepEqual(good.indexes, ['tenant_status_created']);
  assert.equal(good.evidence.collectionScans.length, 0);

  const bad = analyzer.analyze({ queryPlanner: { winningPlan: { stage: 'SORT', inputStage: { stage: 'COLLSCAN' } } }, executionStats: { nReturned: 1, totalDocsExamined: 5000, executionTimeMillis: 2500 } }, { rejectCollectionScan: true, rejectBlockingSort: true, rejectSlow: true });
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.some((issue) => issue.code === 'DATA_QUERY_COLLECTION_SCAN'));
  assert.ok(bad.issues.some((issue) => issue.code === 'DATA_QUERY_BLOCKING_SORT'));
  assert.ok(bad.recommendations.length >= 2);
});

test('migration safety classification combines operation type with deployment evidence', () => {
  const classifier = new MigrationSafetyClassifier();
  const result = classifier.classifyAll([
    { type: 'createIndex', collection: 'users' },
    { type: 'dropField', collection: 'users', field: 'legacy' },
  ], {
    collection: { documentCount: 12_000_000, storageSizeBytes: 8_000_000_000 },
    topology: { type: 'ReplicaSetWithPrimary', members: 3 },
    replication: { lagSeconds: 45 },
    server: { supportsOnlineIndexBuild: true },
  });
  assert.equal(result.safe, false);
  assert.equal(result.changes[0].online, true);
  assert.equal(result.changes[1].destructive, true);
  assert.ok(result.changes.some((change) => change.approvals.length > 0));
});
