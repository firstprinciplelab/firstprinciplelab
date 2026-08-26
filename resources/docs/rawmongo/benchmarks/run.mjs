#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import BSON, { EJSON, RawMongoBsonCodec, createBSON } from '#bson';
import {
  Model, MongoRepository, QueryBuilder, TenantContext, UnitOfWork,
} from '#rawmongo/orm';
import {
  FieldProtector, QueryAst, RawMongoAuditChain, RawMongoFlightRecorder,
  RawMongoTracer, SchemaManifest,
} from '#rawmongo/enterprise';
import { RawMongoMetrics } from '#rawmongo/observability';
import { WireProtocol } from '#rawmongo/core';
import { MemoryMongoClient } from '#rawmongo/testing';
import { QueryPlanAnalyzer } from '#rawmongo/studio';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const requestedIterations = Math.max(10, Number(process.env.BENCH_ITERATIONS || 2_000));
const warmupIterations = Math.max(10, Number(process.env.BENCH_WARMUP || 200));

class BenchUser extends Model {
  static collectionName = 'benchmark_users';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: String, required: false }),
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    count: Object.freeze({ type: Number, default: 0 }),
  });
  static fillable = Object.freeze(['tenant_id', 'name', 'email', 'count']);
}

function percentile(sorted, value) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((value / 100) * sorted.length) - 1));
  return sorted[index];
}

async function benchmark(name, operation, options = {}) {
  const iterations = Math.max(1, Number(options.iterations || requestedIterations));
  for (let index = 0; index < Math.min(warmupIterations, iterations); index++) await operation(index, true);
  const samples = new Array(iterations);
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  const memoryBefore = process.memoryUsage();
  const started = performance.now();
  for (let index = 0; index < iterations; index++) {
    const one = performance.now();
    await operation(index, false);
    samples[index] = performance.now() - one;
  }
  const durationMs = performance.now() - started;
  loop.disable();
  const memoryAfter = process.memoryUsage();
  samples.sort((a, b) => a - b);
  return Object.freeze({
    name,
    iterations,
    durationMs,
    operationsPerSecond: iterations / (durationMs / 1000),
    latencyMs: {
      min: samples[0] || 0,
      mean: samples.reduce((sum, value) => sum + value, 0) / samples.length,
      p50: percentile(samples, 50),
      p95: percentile(samples, 95),
      p99: percentile(samples, 99),
      max: samples.at(-1) || 0,
    },
    eventLoopDelayMs: {
      mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0,
      p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0,
    },
    memoryDeltaBytes: {
      rss: memoryAfter.rss - memoryBefore.rss,
      heapUsed: memoryAfter.heapUsed - memoryBefore.heapUsed,
      external: memoryAfter.external - memoryBefore.external,
    },
    topology: options.topology || 'offline',
    claim: 'This is a local microbenchmark, not a comparative framework claim.',
  });
}

const client = new MemoryMongoClient({ defaultDb: 'benchmarks' });
await client.connect();
BenchUser.setClient(client); BenchUser.setDatabase('benchmarks');
const collection = client.db().collection('benchmark_documents');
const small = { name: 'RawMongo', enabled: true, count: 7, tags: ['a', 'b'], nested: { depth: 1 } };
const encodedSmall = BSON.serialize(small);
const protocol = new WireProtocol({ segmentedWire: false, checksum: true, verifyChecksum: true });
const wire = protocol.encode({ ping: 1, $db: 'admin' }, { checksum: true, contiguous: true });
const bsonRuntime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const codec = new RawMongoBsonCodec(bsonRuntime);
const repository = new MongoRepository(BenchUser);
const metrics = new RawMongoMetrics({ enabled: true, prefix: 'bench', maxSeries: 100 });
const tracer = new RawMongoTracer({ enabled: true, maxFinished: 16 });
const flight = new RawMongoFlightRecorder({ enabled: true, maxItems: 32, maxBytes: 64 * 1024 });
const protector = new FieldProtector({ keys: [{ id: 'bench', secret: Buffer.alloc(32, 3), primary: true }] });
const chain = new RawMongoAuditChain({ secret: Buffer.alloc(32, 4), keyId: 'bench', stream: 'bench' });
let insertSequence = 0;

const scenarios = [
  ['01-bson-serialize-small', () => BSON.serialize(small)],
  ['02-bson-deserialize-small', () => BSON.deserialize(encodedSmall)],
  ['03-bson-ejson-roundtrip', () => EJSON.parse(EJSON.stringify(small))],
  ['04-bson-size-calculation', () => BSON.calculateObjectSize(small)],
  ['05-wire-opmsg-encode', () => protocol.encode({ ping: 1, $db: 'admin' }, { checksum: true, contiguous: true })],
  ['06-wire-opmsg-decode', () => protocol.decode(wire, { verifyChecksum: true })],
  ['07-bson-segmented-opmsg', () => { const message = codec.encodeOpMsg({ insert: 'items', $db: 'benchmarks' }, { identifier: 'documents', documents: [small] }); message.release(); }],
  ['08-memory-insert-one', async () => { insertSequence += 1; return collection.insertOne({ _id: `insert-${insertSequence}`, value: insertSequence }); }],
  ['09-memory-find-one', async () => collection.findOne({ value: { $gte: 0 } })],
  ['10-memory-update-one', async () => collection.updateOne({ value: { $gte: 0 } }, { $inc: { value: 1 } })],
  ['11-query-ast-compile', () => new QueryAst({ collection: 'users', security: [{ name: 'tenant', predicate: { tenant_id: 't1' }, protected: true }], predicate: { active: true } }).compile()],
  ['12-query-builder-compile', () => BenchUser.query().where('count', '>=', 1).orderBy('name').limit(20).toAst().compile()],
  ['13-model-hydration', () => new BenchUser({ _id: 'bench', name: 'Ada', email: 'ada@example.test', count: 1 }, { exists: true })],
  ['14-model-validation-and-make', () => new BenchUser({ name: 'Ada', email: 'ADA@EXAMPLE.TEST' }).toObject()],
  ['15-repository-query', () => repository.where('count', '>=', 0).limit(10).toAst().compile()],
  ['16-tenant-context', () => TenantContext.run('tenant-a', () => TenantContext.get())],
  ['17-unit-of-work-plan', () => { const uow = new UnitOfWork(client, { outbox: false, audit: false, maxEntities: 10 }); uow.persist(new BenchUser({ name: 'Ada', email: 'ada@example.test' })); return uow.plan(); }],
  ['18-field-protection', () => protector.protectDocument({ tenant_id: 't1', email: 'ada@example.test' }, { tenantField: 'tenant_id', fields: { email: { blindIndex: 'email_lookup', lowercase: true } } })],
  ['19-audit-seal-verify', (index) => { const record = chain.seal({ _id: `audit-${index}`, action: 'bench' }); return chain.verify(record); }],
  ['20-metrics-record', (index) => { metrics.increment('operations_total', 1, { operation: `op-${index % 4}` }); metrics.observe('duration_ms', index % 10, { operation: `op-${index % 4}` }); }],
  ['21-trace-and-flight', (index) => { const span = tracer.startSpan('bench'); span.setAttribute('slot', index % 4).end(); flight.record('bench', { slot: index % 4, password: 'redacted' }); }],
  ['22-schema-and-plan-analysis', () => { SchemaManifest.compile({ application: 'bench', database: 'bench', collections: [{ name: 'users', indexes: [{ key: { email: 1 }, options: { name: 'users_email' } }] }] }); return new QueryPlanAnalyzer().analyze({ queryPlanner: { winningPlan: { stage: 'IXSCAN' } }, executionStats: { nReturned: 1, totalDocsExamined: 1, totalKeysExamined: 1, executionTimeMillis: 1 } }); }],
];

const results = [];
try {
  for (const [name, operation] of scenarios) {
    const iterations = name.startsWith('08-') ? Math.min(500, requestedIterations) : requestedIterations;
    results.push(await benchmark(name, operation, { iterations }));
    process.stdout.write(`${name}: ${Math.round(results.at(-1).operationsPerSecond).toLocaleString()} ops/s\n`);
  }
} finally {
  chain.close();
  await codec.close();
  await client.close();
}

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.versions.node,
    v8: process.versions.v8,
    platform: process.platform,
    architecture: process.arch,
    cpus: (await import('node:os')).cpus().length,
  },
  methodology: {
    warmupIterations,
    requestedIterations,
    scenarios: results.length,
    externalMongoDB: false,
    comparativeClaims: false,
    note: 'Results measure this machine and this isolated process only. They do not establish superiority over another driver or framework.',
  },
  results,
};
await writeFile(path.join(root, 'benchmarks/results-current.json'), `${JSON.stringify(report, null, 2)}\n`);
const markdown = [
  '# RawMongo cookbook benchmark results', '',
  `Generated: ${report.generatedAt}`, '',
  '> Local, zero-dependency microbenchmarks. No cross-framework performance claim is made.', '',
  '| Scenario | Iterations | ops/s | p50 ms | p95 ms | p99 ms | topology |',
  '|---|---:|---:|---:|---:|---:|---|',
  ...results.map((entry) => `| ${entry.name} | ${entry.iterations} | ${entry.operationsPerSecond.toFixed(2)} | ${entry.latencyMs.p50.toFixed(4)} | ${entry.latencyMs.p95.toFixed(4)} | ${entry.latencyMs.p99.toFixed(4)} | ${entry.topology} |`),
  '',
].join('\n');
await writeFile(path.join(root, 'benchmarks/RESULTS.md'), markdown);
