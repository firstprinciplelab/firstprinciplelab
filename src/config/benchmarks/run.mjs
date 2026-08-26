#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { createConfig, ConfigKernel } from '../index.js';

function integer(value, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function measure(name, iterations, operation) {
  let checksum = 0;
  const startedAt = performance.now();
  for (let index = 0; index < iterations; index += 1) checksum += Number(operation(index) || 0);
  const elapsedMs = performance.now() - startedAt;
  return {
    name,
    iterations,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    operationsPerSecond: Math.round(iterations / (elapsedMs / 1000)),
    nanosecondsPerOperation: Number(((elapsedMs * 1e6) / iterations).toFixed(2)),
    checksum,
  };
}

const iterations = integer(process.env.CONFIG_BENCH_ITERATIONS, 1_000_000, 1, 50_000_000);
const keys = integer(process.env.CONFIG_BENCH_KEYS, 10_000, 1, 250_000);
const tree = { app: { name: 'RawNode', port: 3000 }, values: Object.create(null) };
for (let index = 0; index < keys; index += 1) tree.values[`key${index}`] = index;

const config = createConfig({ profile: 'compat', enterprise: { lastKnownGood: false } });
config.loadSnapshot(tree, { profile: 'compat', watch: false, lastKnownGood: false });
const values = config('values');
for (let index = 0; index < 50_000; index += 1) config.get(`values.key${index % keys}`);

const results = [
  measure('config.get cached path', iterations, (index) => config.get(`values.key${index % keys}`)),
  measure('namespace.get cached view', iterations, (index) => values.get(`key${index % keys}`)),
  measure('config.has cached path', iterations, (index) => config.has(`values.key${index % keys}`)),
];

const transactionIterations = integer(
  process.env.CONFIG_BENCH_TRANSACTION_ITERATIONS,
  Math.min(2_000, Math.max(250, Math.floor(iterations / 500))),
  1,
  100_000,
);
const kernel = new ConfigKernel({
  profile: 'strict',
  initial: { app: { name: 'RawNode', port: 3000, sequence: 0 } },
  lastKnownGood: false,
});
const transactionStartedAt = performance.now();
for (let index = 0; index < transactionIterations; index += 1) {
  const tx = kernel.transaction({ source: 'benchmark' });
  tx.set('app.sequence', index);
  await tx.commit({ persistLastKnownGood: false });
}
const transactionElapsedMs = performance.now() - transactionStartedAt;
results.push({
  name: 'copy-on-write transaction commit (small snapshot)',
  iterations: transactionIterations,
  elapsedMs: Number(transactionElapsedMs.toFixed(3)),
  operationsPerSecond: Math.round(transactionIterations / (transactionElapsedMs / 1000)),
  nanosecondsPerOperation: Number(((transactionElapsedMs * 1e6) / transactionIterations).toFixed(2)),
  checksum: kernel.get('app.sequence'),
});

const largeKernel = new ConfigKernel({ profile: 'strict', initial: tree, lastKnownGood: false });
const largeStartedAt = performance.now();
const largeTransaction = largeKernel.transaction({ source: 'benchmark:large' });
largeTransaction.set('app.sequence', 1);
await largeTransaction.commit({ persistLastKnownGood: false });
const largeElapsedMs = performance.now() - largeStartedAt;
results.push({
  name: 'copy-on-write transaction commit (large snapshot)',
  iterations: 1,
  elapsedMs: Number(largeElapsedMs.toFixed(3)),
  operationsPerSecond: Math.round(1000 / largeElapsedMs),
  nanosecondsPerOperation: Number((largeElapsedMs * 1e6).toFixed(2)),
  checksum: largeKernel.get('app.sequence'),
});

await config.close();
await kernel.close();
await largeKernel.close();

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  node: process.versions.node,
  platform: process.platform,
  architecture: process.arch,
  keys,
  results,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
