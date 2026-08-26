#!/usr/bin/env node
'use strict';

import os from 'node:os';
import path from 'node:path';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdtemp, rm } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { writeFile, mkdir } from 'node:fs/promises';
import {
  createRNFS,
  MemoryMetadata,
  parseURI,
  PolicyEngine,
} from '#fs';
import { createKeyRing } from '#cookbook/key-resolver.mjs';

const OBJECT_BYTES = Math.max(1024, Number(process.env.RNFS_BENCH_OBJECT_BYTES) || 64 * 1024);
const CONCURRENCY = Math.max(1, Math.min(32, Number(process.env.RNFS_BENCH_CONCURRENCY) || 1));
const SCALE = Math.max(0.1, Number(process.env.RNFS_BENCH_SCALE) || 1);
const payload = Buffer.alloc(OBJECT_BYTES, 0x52);

function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
  return sorted[index];
}

async function runWorkers(iterations, task) {
  const timings = new Array(iterations);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, iterations) }, async () => {
    while (cursor < iterations) {
      const index = cursor++;
      const started = performance.now();
      await task(index);
      timings[index] = performance.now() - started;
    }
  }));
  return timings;
}

async function measure(name, options, task) {
  const iterations = Math.max(1, Math.round(options.iterations * SCALE));
  const eventLoop = monitorEventLoopDelay({ resolution: 1 });
  eventLoop.enable();
  const rssBefore = process.memoryUsage().rss;
  const started = performance.now();
  const timings = await runWorkers(iterations, task);
  const elapsedMs = performance.now() - started;
  const rssAfter = process.memoryUsage().rss;
  eventLoop.disable();
  const sorted = [...timings].sort((a, b) => a - b);
  const bytes = (options.bytesPerOperation || 0) * iterations;
  return {
    name,
    iterations,
    concurrency: CONCURRENCY,
    objectBytes: options.bytesPerOperation || 0,
    durability: options.durability || 'not-applicable',
    elapsedMs,
    operationsPerSecond: iterations / (elapsedMs / 1000),
    throughputBytesPerSecond: bytes ? bytes / (elapsedMs / 1000) : 0,
    latencyMs: {
      min: sorted[0] || 0,
      p50: percentile(sorted, 0.50),
      p95: percentile(sorted, 0.95),
      p99: percentile(sorted, 0.99),
      max: sorted.at(-1) || 0,
    },
    memory: {
      rssBefore,
      rssAfter,
      rssDelta: rssAfter - rssBefore,
    },
    eventLoopDelayMs: {
      min: Number.isFinite(eventLoop.min) && eventLoop.min < 1e15 ? eventLoop.min / 1e6 : 0,
      mean: Number.isFinite(eventLoop.mean) ? eventLoop.mean / 1e6 : 0,
      p50: eventLoop.percentile(50) / 1e6,
      p95: eventLoop.percentile(95) / 1e6,
      p99: eventLoop.percentile(99) / 1e6,
      max: Number.isFinite(eventLoop.max) ? eventLoop.max / 1e6 : 0,
    },
  };
}

const root = await mkdtemp(path.join(os.tmpdir(), 'rnfs-bench-'));
const local = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  mounts: { local: { driver: 'local', root: path.join(root, 'local'), fsync: true, followSymlinks: false } },
});
const memory = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  metadata: new MemoryMetadata({ maxRecords: 20_000 }),
  mounts: { memory: { driver: 'memory', maxBytes: 256 * 1024 * 1024 } },
});
const encrypted = createRNFS({
  audit: { enabled: false },
  metrics: { enabled: false },
  encryption: { enabled: true },
  keyResolver: createKeyRing({ primary: 'bench-k1', keys: ['bench-k1'] }).resolver,
  mounts: { local: { driver: 'local', root: path.join(root, 'encrypted'), fsync: true, followSymlinks: false } },
});

const results = [];
try {
  await Promise.all([local.init(), memory.init(), encrypted.init()]);
  await local.write('local://local/read.bin', payload);
  await memory.write('memory://memory/read.bin', payload);
  await memory.write('memory://memory/copy-source.bin', payload);
  await encrypted.write('local://local/read.bin', payload);
  for (let index = 0; index < 500; index++) {
    await memory.write(`memory://memory/meta/${index}.txt`, Buffer.from(String(index)), {
      metadata: { group: index % 10, tags: [`group-${index % 10}`] },
    });
  }

  results.push(await measure('local write', { iterations: 20, bytesPerOperation: OBJECT_BYTES, durability: 'fsync=true; RNFS SHA-256 + metadata' },
    (index) => local.write(`local://local/write/${index}.bin`, Readable.from([payload]), { contentLength: payload.length })));

  results.push(await measure('local read', { iterations: 30, bytesPerOperation: OBJECT_BYTES, durability: 'source created with fsync=true' }, async () => {
    const stream = await local.read('local://local/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('memory write', { iterations: 200, bytesPerOperation: OBJECT_BYTES, durability: 'ephemeral; bounded memory driver' },
    (index) => memory.write(`memory://memory/write/${index}.bin`, payload)));

  results.push(await measure('memory read', { iterations: 500, bytesPerOperation: OBJECT_BYTES, durability: 'ephemeral; bounded memory driver' }, async () => {
    const stream = await memory.read('memory://memory/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('stream copy', { iterations: 50, bytesPerOperation: OBJECT_BYTES, durability: 'cross-object RNFS copy with verification metadata' },
    (index) => memory.copy('memory://memory/copy-source.bin', `memory://memory/copy/${index}.bin`, { verify: true })));

  results.push(await measure('range read', { iterations: 500, bytesPerOperation: 4096, durability: 'native memory range' }, async () => {
    const stream = await memory.read('memory://memory/read.bin', { range: { start: 1024, end: 5119 } });
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('hash verification', { iterations: 50, bytesPerOperation: OBJECT_BYTES, durability: 'SHA-256 over stream' },
    () => memory.verify('memory://memory/read.bin')));

  results.push(await measure('encrypted write', { iterations: 15, bytesPerOperation: OBJECT_BYTES, durability: 'fsync=true; AES-256-GCM + SHA-256 + metadata' },
    (index) => encrypted.write(`local://local/write/${index}.bin`, payload)));

  results.push(await measure('encrypted read', { iterations: 20, bytesPerOperation: OBJECT_BYTES, durability: 'AES-256-GCM authenticated decryption' }, async () => {
    const stream = await encrypted.read('local://local/read.bin');
    for await (const _chunk of stream) {}
  }));

  results.push(await measure('metadata search', { iterations: 200, durability: 'bounded memory metadata, limit=25' },
    () => memory.search({ tags: ['group-4'] }, { limit: 25, page: true })));

  results.push(await measure('listing', { iterations: 100, durability: 'bounded memory listing, limit=50' },
    () => memory.list('memory://memory/meta', { limit: 50 })));

  results.push(await measure('URI parsing', { iterations: 20_000, durability: 'pure validation/normalization' },
    (index) => parseURI(`local://local/bench/${index}.txt`)));

  const policy = new PolicyEngine({
    defaultEffect: 'deny',
    roles: { writer: { allow: [{ actions: ['read', 'write'], resources: ['local://private/*'] }] } },
  });
  results.push(await measure('policy checks', { iterations: 10_000, durability: 'pure policy evaluation' },
    () => policy.check({ action: 'write', resource: 'local://private/tenant/a.txt', authContext: { roles: ['writer'] } })));

  results.push(await measure('operation-pipeline overhead', { iterations: 1000, durability: 'full RNFS exists operation; memory driver' },
    () => memory.exists('memory://memory/read.bin')));
} finally {
  await Promise.allSettled([local.close(), memory.close(), encrypted.close()]);
  await rm(root, { recursive: true, force: true });
}

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    release: os.release(),
    architecture: process.arch,
    cpuModel: os.cpus()[0]?.model || 'unknown',
    logicalCpuCount: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    objectBytes: OBJECT_BYTES,
    concurrency: CONCURRENCY,
    scale: SCALE,
  },
  comparisonPolicy: 'No direct Node filesystem comparison is reported because the benchmarked RNFS local writes also perform SHA-256, metadata, operation tracking, and configured fsync. A direct baseline would not be feature-equivalent.',
  results,
};

await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/latest.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
