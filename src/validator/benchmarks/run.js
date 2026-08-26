#!/usr/bin/env node
'use strict';

const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const v8 = require('node:v8');
const api = require('../index.cjs');

function integerArg(name, fallback, minimum = 1, maximum = Number.MAX_SAFE_INTEGER) {
  const index = process.argv.indexOf(name);
  const value = index === -1 ? fallback : Number(process.argv[index + 1]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

function stringArg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : String(process.argv[index + 1] || fallback);
}

function percentile(values, quantile) {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  const index = Math.min(ordered.length - 1, Math.max(0, Math.ceil(quantile * ordered.length) - 1));
  return ordered[index];
}

function memorySnapshot() {
  const value = process.memoryUsage();
  return {
    rss: value.rss,
    heapUsed: value.heapUsed,
    heapTotal: value.heapTotal,
    external: value.external,
    arrayBuffers: value.arrayBuffers || 0,
  };
}

function memoryDelta(before, after) {
  return Object.fromEntries(Object.keys(after).map((key) => [key, after[key] - (before[key] || 0)]));
}

function reservoirPush(samples, value, seen, limit) {
  if (samples.length < limit) {
    samples.push(value);
    return;
  }
  const slot = ((seen * 2_654_435_761) >>> 0) % seen;
  if (slot < limit) samples[slot] = value;
}

function immediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function runScenario(name, operation, options = {}) {
  const iterations = options.iterations;
  const warmup = options.warmup;
  const yieldEvery = options.yieldEvery;
  const sampleLimit = options.sampleLimit;

  for (let index = 0; index < warmup; index++) {
    await operation(index);
    if ((index + 1) % yieldEvery === 0) await immediate();
  }

  global.gc?.();
  const before = memorySnapshot();
  const loop = monitorEventLoopDelay({ resolution: 10 });
  const samples = [];
  let sampleSeen = 0;
  let checksum = 0;
  loop.enable();
  const started = performance.now();

  for (let index = 0; index < iterations; index++) {
    const opStarted = performance.now();
    const value = await operation(index);
    const elapsed = performance.now() - opStarted;
    sampleSeen++;
    reservoirPush(samples, elapsed, sampleSeen, sampleLimit);
    checksum += Number(value === true || value?.isValid === true || value?.valid === true);
    if ((index + 1) % yieldEvery === 0) await immediate();
  }

  const durationMs = performance.now() - started;
  loop.disable();
  const after = memorySnapshot();
  return {
    name,
    iterations,
    durationMs,
    operationsPerSecond: iterations / (durationMs / 1_000),
    averageOperationMs: durationMs / iterations,
    latencyMs: {
      p50: percentile(samples, 0.50),
      p95: percentile(samples, 0.95),
      p99: percentile(samples, 0.99),
      max: percentile(samples, 1),
      sampled: samples.length,
      seen: sampleSeen,
    },
    eventLoopDelayMs: {
      mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0,
      p95: Number.isFinite(loop.percentile(95)) ? loop.percentile(95) / 1e6 : 0,
      p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0,
      max: Number.isFinite(loop.max) ? loop.max / 1e6 : 0,
    },
    memoryDeltaBytes: memoryDelta(before, after),
    checksum,
  };
}

function humanNumber(value) {
  return Math.round(value).toLocaleString('en-US');
}

function humanBytes(value) {
  const sign = value < 0 ? '-' : '';
  let number = Math.abs(value);
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let unit = 0;
  while (number >= 1024 && unit < units.length - 1) { number /= 1024; unit++; }
  return `${sign}${number.toFixed(unit ? 2 : 0)} ${units[unit]}`;
}

async function main() {
  const iterations = integerArg('--iterations', Number(process.env.ITERATIONS || 10_000), 100, 10_000_000);
  const compileIterations = integerArg('--compile-iterations', Math.max(100, Math.floor(iterations / 20)), 10, 1_000_000);
  const warmup = integerArg('--warmup', Math.min(2_000, Math.max(100, Math.floor(iterations / 10))), 1, 1_000_000);
  const yieldEvery = integerArg('--yield-every', 256, 1, 100_000);
  const sampleLimit = integerArg('--sample-limit', 20_000, 100, 1_000_000);
  const selected = new Set(stringArg('--scenario', 'all').split(',').map((value) => value.trim()).filter(Boolean));
  const include = (name) => selected.has('all') || selected.has(name);

  const universalModule = await import('../src/universal/index.mjs');
  const enterprise = new api.ValidatorManager({
    profile: 'strict',
    observability: { enabled: false, emitEvents: false },
    compilerCacheMax: 2_048,
    compilerCacheMaxBytes: 64 * 1024 * 1024,
  });
  const universal = new universalModule.UniversalValidatorManager({
    profile: 'strict',
    target: 'universal',
    observability: { enabled: false },
    cache: { maxEntries: 2_048, maxBytes: 64 * 1024 * 1024 },
  });

  const enterpriseSchema = {
    email: 'required|string|email|maxLength:255',
    age: 'required|integer|min:13|max:130',
    name: 'required|string|minLength:2|maxLength:120',
    role: 'required|string|in:member,admin,editor',
  };
  const universalSchema = universalModule.Schema.object({
    email: universalModule.Rule.string().required().email().trim().lower().maxLength(255),
    age: universalModule.Rule.integer().required().min(13).max(130).coerce(),
    name: universalModule.Rule.string().required().trim().minLength(2).maxLength(120),
    role: universalModule.Rule.string().required().oneOf(['member', 'admin', 'editor']),
  }).id('bench.users.create').version('1.0.0').strict();
  const validInput = { email: ' PERSON@EXAMPLE.COM ', age: '29', name: 'Ada Lovelace', role: 'member' };
  const enterpriseInput = { email: 'person@example.com', age: 29, name: 'Ada Lovelace', role: 'member' };

  const enterpriseCompiled = enterprise.make(enterpriseSchema);
  const universalCompiled = universal.make(universalSchema);
  const results = [];
  const common = { iterations, warmup, yieldEvery, sampleLimit };

  if (include('enterprise-sync')) results.push(await runScenario('enterprise-sync', () => enterpriseCompiled.validate(enterpriseInput), common));
  if (include('universal-sync')) results.push(await runScenario('universal-sync', () => universalCompiled.validate(validInput), common));
  if (include('enterprise-async')) results.push(await runScenario('enterprise-async', () => enterpriseCompiled.validateAsync(enterpriseInput), common));
  if (include('universal-async')) results.push(await runScenario('universal-async', () => universalCompiled.validateAsync(validInput), common));

  if (include('universal-incremental')) {
    const previous = { ...validInput, name: 'Ada' };
    const next = { ...validInput, name: 'Ada Lovelace' };
    results.push(await runScenario('universal-incremental', () => universal.validateChanged(universalSchema, previous, next), common));
  }

  if (include('enterprise-compile')) {
    let sequence = 0;
    results.push(await runScenario('enterprise-compile', () => {
      const key = sequence++;
      return enterprise.compile({ ...enterpriseSchema, [`marker_${key}`]: 'string|maxLength:8' }, { cache: false });
    }, { ...common, iterations: compileIterations, warmup: Math.min(50, warmup) }));
  }

  if (include('universal-compile')) {
    let sequence = 0;
    results.push(await runScenario('universal-compile', () => {
      const key = sequence++;
      return universal.compile({ ...universalSchema.fields, [`marker_${key}`]: universalModule.Rule.string().optional().maxLength(8) }, { cache: false });
    }, { ...common, iterations: compileIterations, warmup: Math.min(50, warmup) }));
  }

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runtime: {
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      cpus: require('node:os').cpus().length,
      heapLimitBytes: v8.getHeapStatistics().heap_size_limit,
      exposedGc: typeof global.gc === 'function',
    },
    configuration: { iterations, compileIterations, warmup, yieldEvery, sampleLimit, selected: [...selected] },
    results,
    cache: {
      enterprise: enterprise.compilerCacheStats(),
      universal: universal.cacheStats(),
    },
  };

  await universal.close();
  await enterprise.close();

  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  process.stdout.write('RawNode Validator v3 zero-dependency benchmark\n');
  process.stdout.write(`Node ${report.runtime.node} · ${report.runtime.platform}/${report.runtime.arch} · ${report.runtime.cpus} CPUs\n\n`);
  for (const result of results) {
    process.stdout.write([
      `${result.name}`,
      `  ${humanNumber(result.operationsPerSecond)} operations/s`,
      `  ${result.averageOperationMs.toFixed(6)} ms average`,
      `  p95 ${result.latencyMs.p95.toFixed(6)} ms · p99 ${result.latencyMs.p99.toFixed(6)} ms`,
      `  event-loop p99 ${result.eventLoopDelayMs.p99.toFixed(3)} ms`,
      `  heap delta ${humanBytes(result.memoryDeltaBytes.heapUsed)}`,
      '',
    ].join('\n'));
  }
}

main().catch((error) => {
  process.stderr.write(`[rawnode-validator:bench] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
