#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RawNodeCache as CurrentCache } from '../../src/cache/index.js';

const baselinePath = process.argv[2];
if (!baselinePath) throw new Error('Usage: node benchmarks/compare-cache.mjs <baseline-entry.js> [iterations] [samples]');
const iterations = Math.max(10_000, Number(process.argv[3]) || 1_000_000);
const samples = Math.max(3, Number(process.argv[4]) || 7);
const baselineModule = await import(pathToFileURL(path.resolve(baselinePath)).href);
const BaselineCache = baselineModule.RawNodeCache || baselineModule.default;
if (typeof BaselineCache !== 'function') throw new Error('Baseline entry does not export RawNodeCache/default.');

function median(values) { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; }
function exercise(Cache, label) {
  const get = []; const set = []; let checksum = 0;
  for (let sample = 0; sample < samples; sample++) {
    const cache = new Cache({ profile: 'compat', redis: false, checkperiod: 0, ttlEngine: 'heap', maxItems: 4096 });
    for (let index = 0; index < 1024; index++) cache.set(`bench:${index}`, index, 0, { l2: false, emit: false });
    for (let index = 0; index < 100_000; index++) checksum += Number(cache.get(`bench:${index & 1023}`, { quiet: true }) || 0);
    let started = performance.now();
    for (let index = 0; index < iterations; index++) checksum += Number(cache.get(`bench:${index & 1023}`, { quiet: true }) || 0);
    get.push(iterations / ((performance.now() - started) / 1000));
    started = performance.now();
    for (let index = 0; index < iterations; index++) cache.set(`bench:${index & 1023}`, index, 0, { l2: false, emit: false });
    set.push(iterations / ((performance.now() - started) / 1000));
    cache.close?.();
  }
  return { label, samples, iterations, getOpsPerSecond: Math.round(median(get)), setOpsPerSecond: Math.round(median(set)), checksum };
}

const baseline = exercise(BaselineCache, 'baseline');
const current = exercise(CurrentCache, 'enterprise-compat');
const result = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  runtime: process.version,
  baselineEntry: path.resolve(baselinePath),
  baseline,
  current,
  ratio: {
    get: Number((current.getOpsPerSecond / baseline.getOpsPerSecond).toFixed(4)),
    set: Number((current.setOpsPerSecond / baseline.setOpsPerSecond).toFixed(4)),
  },
  note: 'In-process microbenchmark. Use end-to-end load tests for application conclusions.',
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
