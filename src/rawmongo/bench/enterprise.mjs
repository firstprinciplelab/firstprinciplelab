#!/usr/bin/env node
'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(process.env.RAWMONGO_ROOT || process.cwd());
const baselineRoot = process.env.RAWMONGO_BASELINE_ROOT ? path.resolve(process.env.RAWMONGO_BASELINE_ROOT) : null;
const iterations = Math.max(100, Number(process.env.BENCH_ITERATIONS || process.argv[2] || 20_000));
const currentProtocol = await import(pathToFileURL(path.join(root, 'core/protocol.js')).href);
const current = await import(pathToFileURL(path.join(root, 'index.js')).href);

function memory() {
  const value = process.memoryUsage();
  return { rss: value.rss, heapUsed: value.heapUsed, external: value.external, arrayBuffers: value.arrayBuffers };
}
function percentile(values, p) {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.floor((ordered.length - 1) * p))];
}
async function benchmark(name, count, callback) {
  for (let index = 0; index < Math.min(1_000, count); index++) await callback(index);
  const samples = [];
  const before = memory();
  const started = performance.now();
  let sliceStarted = started;
  const sampleEvery = Math.max(1, Math.floor(count / 1_000));
  for (let index = 0; index < count; index++) {
    await callback(index);
    if ((index + 1) % sampleEvery === 0) {
      const now = performance.now();
      samples.push((now - sliceStarted) / sampleEvery);
      sliceStarted = now;
    }
  }
  const durationMS = performance.now() - started;
  const after = memory();
  return {
    name,
    iterations: count,
    durationMS,
    operationsPerSecond: count / (durationMS / 1_000),
    nanosecondsPerOperation: durationMS * 1e6 / count,
    sampleLatencyMS: { p50: percentile(samples, 0.50), p95: percentile(samples, 0.95), p99: percentile(samples, 0.99), max: Math.max(0, ...samples) },
    memoryDelta: Object.fromEntries(Object.keys(after).map((key) => [key, after[key] - before[key]])),
  };
}

const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();
const results = [];
async function wireWorker(label, sourceRoot, strictFlags) {
  const loader = path.join(root, 'tests/helpers/register-loader.mjs');
  const worker = path.join(root, 'bench/wire-worker.mjs');
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', loader, worker], {
      cwd: root,
      env: {
        ...process.env,
        WIRE_ROOT: sourceRoot,
        WIRE_LABEL: label,
        WIRE_ITERATIONS: String(Math.max(5_000, iterations)),
        WIRE_ROUNDS: String(process.env.WIRE_ROUNDS || 7),
        WIRE_STRICT: strictFlags ? 'true' : 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code !== 0) reject(new Error(`Wire benchmark [${label}] failed (${code}): ${stderr}`));
      else { try { resolve(JSON.parse(stdout)); } catch (error) { reject(new Error(`Wire benchmark [${label}] emitted invalid JSON: ${error.message}`)); } }
    });
  });
}

results.push(await wireWorker('current', root, true));
if (baselineRoot) results.push(await wireWorker('baseline', baselineRoot, false));

const segmentedWire = new currentProtocol.WireProtocol({ segmentedWire: true, segmentedThresholdBytes: 1, verifyChecksum: false });
const documents = Array.from({ length: 64 }, (_value, index) => ({ index, tenant_id: 'tenant-1', payload: 'x'.repeat(512) }));
results.push(await benchmark('current.op_msg.segmented.batch_encode', Math.max(100, Math.floor(iterations / 10)), () => {
  const message = segmentedWire.encode({ insert: 'events', ordered: false, $db: 'application' }, { identifier: 'documents', documents, segmented: true });
  message?.release?.();
}));

results.push(await benchmark('current.operation_ledger.acknowledged_lifecycle', iterations, (index) => {
  const context = { operationId: `bench-${index}`, phase: 'created', delivery: 'notAdmitted' };
  const ledger = new current.OperationExecutionRecord(context, { historyLimit: 12 });
  ledger.begin().beginAttempt(0).checkedOut('db:27017', index).writing().serverResult().acknowledge().startPostAck().complete();
}));

const astInput = {
  database: 'application', collection: 'users',
  security: [{ tenant_id: 'tenant-1' }, { deleted_at: null }],
  predicate: { $and: [{ active: true }, { role: { $in: ['admin', 'member'] } }] },
  projection: { email: 1, profile: 1 }, sort: { updated_at: -1 }, limit: 50,
};
results.push(await benchmark('current.query_ast.compile_and_fingerprint', iterations, () => {
  const ast = new current.QueryAst(astInput);
  ast.compile();
  void ast.fingerprint;
}));

const budget = new current.ResourceBudget({ name: 'bench', limitBytes: 1024 * 1024 * 1024 });
results.push(await benchmark('current.resource_budget.reserve_release', iterations * 2, (index) => {
  const reservation = budget.reserve(256 + (index % 1024), 'bench');
  reservation.release();
}));

loop.disable();
const byName = Object.fromEntries(results.map((result) => [result.name, result]));
const comparisons = {};
if (byName['baseline.op_msg.contiguous.encode_decode']) {
  const before = byName['baseline.op_msg.contiguous.encode_decode'].operationsPerSecond;
  const after = byName['current.op_msg.contiguous.encode_decode'].operationsPerSecond;
  comparisons.contiguousWireThroughputRatio = after / before;
  comparisons.contiguousWirePercentChange = ((after - before) / before) * 100;
}
const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  node: process.versions.node,
  platform: `${process.platform}-${process.arch}`,
  iterations,
  results,
  comparisons,
  eventLoopDelayMS: {
    mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0,
    p95: Number.isFinite(loop.percentile(95)) ? loop.percentile(95) / 1e6 : 0,
    p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0,
    max: Number.isFinite(loop.max) ? loop.max / 1e6 : 0,
  },
  finalMemory: memory(),
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
