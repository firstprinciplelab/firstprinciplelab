#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRNFS } from '../src/fs/index.js';

const args = Object.fromEntries(process.argv.slice(2).filter((value) => value.startsWith('--')).map((value) => {
  const equal = value.indexOf('=');
  return equal === -1 ? [value.slice(2), true] : [value.slice(2, equal), value.slice(equal + 1)];
}));
const memoryIterations = boundedInt(args.memory, 5000, 10, 1000000);
const localIterations = boundedInt(args.local, 500, 10, 100000);
const payloadBytes = boundedInt(args.bytes, 1024, 1, 16 * 1024 * 1024);
const samples = boundedInt(args.samples, 5, 1, 30);
const payload = Buffer.alloc(payloadBytes, 0x61);
const eventLoop = monitorEventLoopDelay({ resolution: 10 });
eventLoop.enable();

const temporary = await mkdtemp(path.join(os.tmpdir(), 'rnfs-bench-'));
try {
  const results = [];
  results.push(await sample('map.set/get', samples, async () => {
    const map = new Map();
    for (let index = 0; index < memoryIterations; index++) map.set(`k${index}`, Buffer.from(payload));
    let bytes = 0;
    for (let index = 0; index < memoryIterations; index++) bytes += map.get(`k${index}`).length;
    return { operations: memoryIterations * 2, bytes };
  }));

  results.push(await sample('rnfs.memory.write/read', samples, async () => {
    const fs = createRNFS({
      audit: { enabled: false },
      metrics: { maxSeries: 64, historyLimit: 64 },
      execution: { maxConcurrent: 64, maxQueued: 1024, defaultTimeoutMs: 30000 },
      mounts: { memory: { driver: 'memory', maxBytes: payloadBytes * 2, maxTotalBytes: payloadBytes * memoryIterations * 2 } },
    });
    let bytes = 0;
    try {
      for (let index = 0; index < memoryIterations; index++) await fs.write(`memory://memory/k${index}`, payload, { contentLength: payload.length });
      for (let index = 0; index < memoryIterations; index++) {
        const stream = await fs.read(`memory://memory/k${index}`);
        for await (const chunk of stream) bytes += chunk.length;
      }
    } finally { await fs.close(); }
    return { operations: memoryIterations * 2, bytes };
  }));

  results.push(await sample('node.fs.write/read', samples, async () => {
    const directory = path.join(temporary, `node-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    await import('node:fs/promises').then(({ mkdir }) => mkdir(directory, { recursive: true }));
    let bytes = 0;
    try {
      for (let index = 0; index < localIterations; index++) await writeFile(path.join(directory, `k${index}`), payload);
      for (let index = 0; index < localIterations; index++) bytes += (await readFile(path.join(directory, `k${index}`))).length;
    } finally { await rm(directory, { recursive: true, force: true }); }
    return { operations: localIterations * 2, bytes };
  }));

  results.push(await sample('rnfs.local.write/read', samples, async () => {
    const directory = path.join(temporary, `rnfs-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const fs = createRNFS({
      audit: { enabled: false },
      metrics: { maxSeries: 64, historyLimit: 64 },
      execution: { maxConcurrent: 32, maxQueued: 512, defaultTimeoutMs: 30000 },
      mounts: { local: { driver: 'local', root: directory, fsync: args.fsync !== 'false' } },
    });
    let bytes = 0;
    try {
      for (let index = 0; index < localIterations; index++) await fs.write(`local://local/k${index}`, payload, { contentLength: payload.length });
      for (let index = 0; index < localIterations; index++) {
        const stream = await fs.read(`local://local/k${index}`);
        for await (const chunk of stream) bytes += chunk.length;
      }
    } finally { await fs.close(); await rm(directory, { recursive: true, force: true }); }
    return { operations: localIterations * 2, bytes };
  }));

  eventLoop.disable();
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runtime: { node: process.version, platform: process.platform, arch: process.arch, cpus: os.cpus().length },
    parameters: { memoryIterations, localIterations, payloadBytes, samples, localFsync: args.fsync !== 'false' },
    eventLoopDelayMs: {
      min: finite(eventLoop.min / 1e6),
      mean: finite(eventLoop.mean / 1e6),
      max: finite(eventLoop.max / 1e6),
      p95: finite(eventLoop.percentile(95) / 1e6),
      p99: finite(eventLoop.percentile(99) / 1e6),
    },
    results,
    notes: [
      'Results are process-local microbenchmarks, not cloud-provider benchmarks.',
      'Node fs and RNFS local runs use the same payload and operation counts; RNFS includes URI, policy, hashing, metadata, admission, and lifecycle work.',
      'The direct Node fs baseline does not compute hashes or persist RNFS metadata and therefore is not feature-equivalent.',
      'Re-run on deployment hardware before making performance claims.',
    ],
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  eventLoop.disable();
  await rm(temporary, { recursive: true, force: true });
}

async function sample(name, count, fn) {
  const measurements = [];
  for (let index = 0; index < count; index++) {
    if (globalThis.gc) globalThis.gc();
    const started = performance.now();
    const result = await fn();
    const durationMs = performance.now() - started;
    measurements.push({ durationMs, ...result, operationsPerSecond: result.operations / durationMs * 1000, mibPerSecond: result.bytes / 1024 / 1024 / (durationMs / 1000) });
  }
  const durations = measurements.map((entry) => entry.durationMs).sort((a, b) => a - b);
  const rates = measurements.map((entry) => entry.operationsPerSecond).sort((a, b) => a - b);
  return {
    name,
    samples: count,
    durationMs: summary(durations),
    operationsPerSecond: summary(rates),
    mibPerSecond: summary(measurements.map((entry) => entry.mibPerSecond).sort((a, b) => a - b)),
    operationsPerSample: measurements[0]?.operations || 0,
    bytesPerSample: measurements[0]?.bytes || 0,
  };
}
function summary(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return { min: finite(values[0]), median: finite(values[Math.floor(values.length / 2)]), mean: finite(mean), max: finite(values.at(-1)) };
}
function finite(value) { return Number.isFinite(value) ? Number(value.toFixed(3)) : null; }
function boundedInt(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
}
