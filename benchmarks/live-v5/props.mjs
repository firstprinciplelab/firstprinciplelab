#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { LivePropsResolver, prop } from '../../src/live/src/components/LiveProps.js';

class BenchmarkCard {
  static props = {
    id: prop('string').required().immutable(),
    title: prop('string').default('').maxBytes(512),
    count: prop('integer').default(0).coerce(),
    enabled: prop('boolean').default(true).coerce(),
    token: prop('string').required().sensitive(),
  };
}

const iterations = integerArg('--iterations', 25_000);
const warmup = integerArg('--warmup', 2_500);
const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
const input = { id: 'card-42', title: 'RawNode Live', count: '7', enabled: 'true', token: 'server-only' };

for (let index = 0; index < warmup; index++) await resolver.resolve(BenchmarkCard, input);
const samples = [];
const started = performance.now();
for (let index = 0; index < iterations; index++) {
  const before = performance.now();
  await resolver.resolve(BenchmarkCard, input);
  samples.push(performance.now() - before);
}
const durationMs = performance.now() - started;
const report = summarize('typed-props-resolution', iterations, durationMs, samples);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

function integerArg(name, fallback) {
  const index = process.argv.indexOf(name);
  const value = Number(index === -1 ? fallback : process.argv[index + 1]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}
function percentile(sorted, value) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * value) - 1))] || 0;
}
function summarize(scenario, count, durationMs, samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  return {
    scenario,
    count,
    durationMs,
    operationsPerSecond: count / (durationMs / 1_000),
    latencyMs: { p50: percentile(sorted, 0.50), p95: percentile(sorted, 0.95), p99: percentile(sorted, 0.99), max: sorted.at(-1) || 0 },
    environment: { node: process.version, platform: process.platform, architecture: process.arch },
    scope: 'RawNode-only in-process microbenchmark; no network, browser, database, or competitor claim.',
  };
}
