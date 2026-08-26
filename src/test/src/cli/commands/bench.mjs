'use strict';

import { performance } from 'node:perf_hooks';
import { expect } from '../../assertions/expect.mjs';
import { serializeSnapshot } from '../../snapshots/serializer.mjs';
import { globToRegExp } from '../../discovery/GlobMatcher.mjs';

let benchmarkSink = 0;

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction));
  return sorted[index] || 0;
}

function consume(value) {
  benchmarkSink = Math.imul((benchmarkSink ^ (Number(value) >>> 0)) >>> 0, 16_777_619) >>> 0;
}

async function sample(name, fn, { warmup = 3, samples = 10, iterations = 100_000 } = {}) {
  for (let index = 0; index < warmup; index++) consume(fn(iterations));

  const values = [];
  for (let index = 0; index < samples; index++) {
    const start = performance.now();
    consume(fn(iterations));
    values.push(performance.now() - start);
  }

  const median = percentile(values, 0.5);
  return {
    name,
    iterations,
    samples,
    medianMs: median,
    p95Ms: percentile(values, 0.95),
    opsPerSecond: median > 0 ? Math.round(iterations / (median / 1000)) : null,
  };
}

export async function benchmark(options = {}) {
  const settings = {
    warmup: Math.max(0, Number(options.warmup) || 3),
    samples: Math.max(1, Number(options.samples) || 10),
  };

  const results = [];
  const values = Array.from({ length: 256 }, (_unused, index) => index);

  results.push(await sample('toBe assertion', (iterations) => {
    let verified = 0;
    for (let index = 0; index < iterations; index++) {
      const value = values[index & 255];
      expect(value).toBe(index & 255);
      verified += value;
    }
    return verified;
  }, { ...settings, iterations: 50_000 }));

  results.push(await sample('snapshot serialization', (iterations) => {
    let bytes = 0;
    for (let index = 0; index < iterations; index++) {
      const serialized = serializeSnapshot({ id: index, values: [1, 2, 3], nested: { ok: true } });
      bytes += serialized.length;
    }
    return bytes;
  }, { ...settings, iterations: 1_000 }));

  results.push(await sample('glob matching', (iterations) => {
    const regex = globToRegExp('**/*.test.{js,mjs}');
    let matches = 0;
    for (let index = 0; index < iterations; index++) {
      if (regex.test(`src/group-${index % 20}/file-${index}.test.js`)) matches++;
    }
    return matches;
  }, { ...settings, iterations: 100_000 }));

  return {
    schemaVersion: 1,
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    methodology: {
      warmup: settings.warmup,
      samples: settings.samples,
      statistic: 'median and p95 wall-clock time',
      optimizerGuard: 'Each sample contributes a checksum to a module-scoped sink.',
      scope: 'Microbenchmark sanity baseline; not a cross-framework comparison.',
    },
    verification: { sink: benchmarkSink },
    results,
  };
}
