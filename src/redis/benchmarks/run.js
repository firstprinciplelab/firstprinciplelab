#!/usr/bin/env node
'use strict';

import process from 'node:process';
import os from 'node:os';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';

import { encodeCommandParts, encodePipeline } from '../utils/encoders.js';
import { RespParser } from '../core/parser.js';
import { FastQueue } from '../utils/queue.js';
import { RawNodeRedis } from '../client.js';
import { FakeRedisServer } from '../testing/FakeRedisServer.js';

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value == null || value.startsWith('--') ? true : value;
}

const quick = process.argv.includes('--quick');
const json = process.argv.includes('--json');
const scale = Math.max(0.01, Number(arg('--scale', quick ? 0.1 : 1)) || 1);
const repeats = Math.max(1, Number(arg('--repeats', 5)) || 5);

function stats(samples) {
  const values = samples.slice().sort((a, b) => a - b);
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    minMs: values[0],
    medianMs: values[Math.floor(values.length / 2)],
    meanMs: sum / values.length,
    maxMs: values[values.length - 1],
  };
}

async function measure(name, iterations, fn, options = {}) {
  for (let index = 0; index < (options.warmups ?? 2); index++) await fn(iterations);
  const samples = [];
  let operations = iterations;
  for (let index = 0; index < repeats; index++) {
    const started = performance.now();
    const result = await fn(iterations);
    const elapsed = performance.now() - started;
    samples.push(elapsed);
    operations = Number(result?.operations || iterations);
  }
  const summary = stats(samples);
  return {
    name,
    iterations,
    operations,
    repeats,
    ...Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, Math.round(value * 1000) / 1000])),
    opsPerSecond: Math.round(operations / (summary.medianMs / 1000)),
  };
}

async function benchmarkEncoder() {
  const iterations = Math.max(1_000, Math.floor(500_000 * scale));
  return measure('RESP command scatter/gather encoding', iterations, (count) => {
    let bytes = 0;
    for (let index = 0; index < count; index++) {
      const parts = encodeCommandParts(['SET', `bench:${index & 1023}`, `value:${index}`, 'PX', 30_000]);
      for (const part of parts) bytes += part.length;
    }
    return { operations: count, bytes };
  });
}

async function benchmarkPipelineEncoder() {
  const batchSize = 1_000;
  const iterations = Math.max(10, Math.floor(1_000 * scale));
  const commands = Array.from({ length: batchSize }, (_, index) => ['GET', `bench:${index}`]);
  return measure('RESP pipeline encoding', iterations, (count) => {
    let bytes = 0;
    for (let index = 0; index < count; index++) {
      const encoded = encodePipeline(commands);
      const parts = encoded.parts || encoded;
      for (const part of parts) bytes += part.length;
    }
    return { operations: count * batchSize, bytes };
  });
}

async function benchmarkParser() {
  const repliesPerChunk = 1_000;
  const iterations = Math.max(10, Math.floor(1_000 * scale));
  const chunk = Buffer.from('+OK\r\n'.repeat(repliesPerChunk));
  return measure('RESP2 parser', iterations, (count) => {
    const parser = new RespParser({ returnBuffers: false });
    let parsed = 0;
    for (let index = 0; index < count; index++) parsed += parser.process(chunk).length;
    if (parsed !== count * repliesPerChunk) throw new Error(`Parser count mismatch: ${parsed}`);
    return { operations: parsed };
  });
}

async function benchmarkQueue() {
  const iterations = Math.max(10_000, Math.floor(2_000_000 * scale));
  return measure('FastQueue push/shift pair', iterations, (count) => {
    const queue = new FastQueue({ nodePool: true, maxPoolSize: 4_096 });
    for (let index = 0; index < count; index++) {
      queue.push(index);
      if (queue.shift() !== index) throw new Error('FastQueue ordering failure');
    }
    return { operations: count };
  });
}

async function benchmarkClient() {
  const server = new FakeRedisServer();
  await server.listen();
  const client = new RawNodeRedis({
    ...server.address(),
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    publisher: { enabled: false },
    observability: { enabled: false, metrics: false },
    retryStrategy: () => null,
  });
  await client.connectAsync();

  try {
    const sequential = Math.max(100, Math.floor(5_000 * scale));
    const sequentialResult = await measure('client round-trip PING', sequential, async (count) => {
      for (let index = 0; index < count; index++) await client.sendCommand(['PING']);
      return { operations: count };
    }, { warmups: 1 });

    const batchSize = Math.max(100, Math.floor(5_000 * scale));
    const commands = Array.from({ length: batchSize }, () => ['PING']);
    const pipelineResult = await measure('client atomic PING pipeline', batchSize, async () => {
      const replies = await client.pipeline(commands);
      if (replies.length !== batchSize) throw new Error('Pipeline result count mismatch');
      return { operations: batchSize };
    }, { warmups: 1 });

    return [sequentialResult, pipelineResult];
  } finally {
    await client.close({ drain: false });
    await server.close();
  }
}

async function main() {
  const eventLoop = monitorEventLoopDelay({ resolution: 10 });
  eventLoop.enable();
  const startedAt = new Date().toISOString();
  const started = performance.now();

  const results = [];
  results.push(await benchmarkEncoder());
  results.push(await benchmarkPipelineEncoder());
  results.push(await benchmarkParser());
  results.push(await benchmarkQueue());
  results.push(...await benchmarkClient());

  eventLoop.disable();
  const report = {
    schemaVersion: 1,
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Math.round((performance.now() - started) * 1000) / 1000,
    quick,
    scale,
    repeats,
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpus: os.availableParallelism?.() || os.cpus().length,
    },
    eventLoopDelay: {
      meanMs: Number.isFinite(eventLoop.mean) ? Math.round(eventLoop.mean / 1e3) / 1e3 : 0,
      p99Ms: Math.round(eventLoop.percentile(99) / 1e3) / 1e3,
      maxMs: Math.round(eventLoop.max / 1e3) / 1e3,
    },
    results,
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  process.stdout.write('RawNode Redis benchmark\n');
  process.stdout.write(`Node ${report.runtime.node} | ${report.runtime.platform}/${report.runtime.arch} | scale=${scale} | repeats=${repeats}\n\n`);
  for (const result of results) {
    process.stdout.write(`${result.name.padEnd(36)} ${String(result.opsPerSecond).padStart(12)} ops/s  median=${result.medianMs}ms\n`);
  }
  process.stdout.write(`\nEvent-loop delay p99=${report.eventLoopDelay.p99Ms}ms max=${report.eventLoopDelay.maxMs}ms\n`);
}

await main();
