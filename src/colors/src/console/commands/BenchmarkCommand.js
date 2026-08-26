'use strict';

import os from 'node:os';
import { performance } from 'node:perf_hooks';

let benchmarkSink = 0;

function clampInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

function consume(value) {
  if (typeof value === 'string') {
    benchmarkSink = (benchmarkSink + value.length + (value.charCodeAt(value.length - 1) || 0)) >>> 0;
    return;
  }
  if (typeof value === 'number') {
    benchmarkSink = (benchmarkSink + (Number.isFinite(value) ? Math.trunc(value) : 0)) >>> 0;
    return;
  }
  if (Array.isArray(value)) {
    benchmarkSink = (benchmarkSink + value.length) >>> 0;
    return;
  }
  if (value && typeof value === 'object') {
    benchmarkSink = (benchmarkSink + Object.keys(value).length) >>> 0;
    return;
  }
  benchmarkSink = (benchmarkSink + (value == null ? 0 : 1)) >>> 0;
}

function percentile(sorted, value) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(value * sorted.length) - 1));
  return sorted[index];
}

function runCase(label, iterations, callback, options = {}) {
  const warmupIterations = options.warmupIterations || Math.min(iterations, 10_000);
  const rounds = options.rounds || 3;

  for (let index = 0; index < warmupIterations; index++) consume(callback(index));

  const samplesMs = [];
  for (let round = 0; round < rounds; round++) {
    const started = performance.now();
    for (let index = 0; index < iterations; index++) consume(callback(index));
    samplesMs.push(performance.now() - started);
  }

  const sorted = samplesMs.slice().sort((a, b) => a - b);
  const medianMs = percentile(sorted, 0.5);
  const operationsPerSecond = medianMs > 0 ? Math.round(iterations / (medianMs / 1000)) : null;

  return {
    label,
    iterations,
    rounds,
    warmupIterations,
    samplesMs: samplesMs.map((value) => Number(value.toFixed(3))),
    minMs: Number(sorted[0].toFixed(3)),
    medianMs: Number(medianMs.toFixed(3)),
    p95Ms: Number(percentile(sorted, 0.95).toFixed(3)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(3)),
    operationsPerSecond,
    nanosecondsPerOperation: medianMs > 0 ? Math.round((medianMs * 1e6) / iterations) : null,
  };
}

function environmentSnapshot() {
  const cpu = os.cpus?.()?.[0] || null;
  return {
    timestamp: new Date().toISOString(),
    node: process.version,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    cpu: cpu?.model || null,
    logicalCpus: os.availableParallelism?.() || os.cpus?.()?.length || null,
    totalMemoryBytes: os.totalmem?.() || null,
  };
}

export class BenchmarkCommand {
  constructor(colors) {
    this.colors = colors;
  }

  async handle(options = {}) {
    const iterations = clampInteger(options.iterations, 250_000, 1_000, 10_000_000);
    const rounds = clampInteger(options.rounds, 3, 1, 15);
    const warmupIterations = clampInteger(
      options.warmup ?? options.warmupIterations,
      Math.min(iterations, 10_000),
      100,
      Math.min(iterations, 1_000_000),
    );

    const style = this.colors.bold.red;
    const trueColorStyle = this.colors.bold.fg('#5b8cff');
    const compiledLevel1 = style.compile({ level: 1 });
    const compiledLevel3 = trueColorStyle.compile({ level: 3 });
    const structured = this.colors.text('hello').style(style);
    const sharedOptions = { rounds, warmupIterations };
    const rawAnsi = '\x1b[1m\x1b[31mhello\x1b[39m\x1b[22m';

    const results = [
      runCase('raw-string-loop-baseline', iterations, () => rawAnsi, sharedOptions),
      runCase('cached-style-level-0', iterations, () => style('hello', { forceLevel: 0 }), sharedOptions),
      runCase('cached-style-level-1', iterations, () => style('hello', { forceLevel: 1 }), sharedOptions),
      runCase('cached-style-level-3', iterations, () => trueColorStyle('hello', { forceLevel: 3 }), sharedOptions),
      runCase('compiled-style-level-1', iterations, () => compiledLevel1.apply('hello'), sharedOptions),
      runCase('compiled-style-level-3', iterations, () => compiledLevel3.apply('hello'), sharedOptions),
      runCase('interned-chain-resolution-level-1', iterations, () => this.colors.bold.red('hello', { forceLevel: 1 }), sharedOptions),
      runCase('formatter-nested-level-1', iterations, () => this.colors.format.with(
        { forceLevel: 1 },
        '{bold outer {red hello}}',
      ), sharedOptions),
      runCase('structured-ansi-render-level-1', iterations, () => this.colors.render(
        structured,
        { target: 'ansi', forceLevel: 1 },
      ), sharedOptions),
      runCase('parse-hex-color', iterations, () => this.colors.parse('#5b8cff'), sharedOptions),
      runCase('visible-length-ascii', iterations, () => this.colors.visibleLength('hello world'), sharedOptions),
      runCase('visible-length-unicode', iterations, () => this.colors.visibleLength('RawNode 👨‍👩‍👧‍👦 漢字'), sharedOptions),
    ];

    const baseline = results[0].operationsPerSecond || null;
    for (const result of results) {
      result.relativeToRawLoop = baseline && result.operationsPerSecond
        ? Number((result.operationsPerSecond / baseline).toFixed(4))
        : null;
    }

    return {
      schemaVersion: 2,
      package: 'rawnode-colors',
      packageVersion: '1.1.0',
      environment: environmentSnapshot(),
      methodology: {
        iterations,
        rounds,
        warmupIterations,
        statistic: 'median wall-clock duration across rounds',
        sink: benchmarkSink,
        note: 'Directional local microbenchmark. Compare results only on the same machine, Node version, power profile, and workload.',
      },
      memory: process.memoryUsage(),
      results,
    };
  }
}

export default BenchmarkCommand;
