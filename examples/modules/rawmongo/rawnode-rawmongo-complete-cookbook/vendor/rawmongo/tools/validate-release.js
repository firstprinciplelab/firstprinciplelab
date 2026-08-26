#!/usr/bin/env node
'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const root = path.resolve(process.argv[2] || process.cwd());
const validation = path.join(root, 'validation');
const baseline = process.env.RAWMONGO_BASELINE_ROOT || process.argv[3] || null;
const bson = process.env.RAWNODE_BSON_ENTRY || null;
const benchmarkIterations = Math.max(1_000, Number(process.env.VALIDATION_BENCH_ITERATIONS || 20_000));
const benchmarkRounds = Math.max(1, Math.min(10, Number(process.env.VALIDATION_BENCH_ROUNDS || 3)));

if (!baseline) throw new Error('RAWMONGO_BASELINE_ROOT is required.');
if (!bson) throw new Error('RAWNODE_BSON_ENTRY is required.');
await mkdir(validation, { recursive: true });

function run(name, command, args, env = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, RAWMONGO_BASELINE_ROOT: baseline, RAWNODE_BSON_ENTRY: bson, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ name, ok: false, code: null, signal: null, stdout, stderr, error: error.message, durationMS: performance.now() - started }));
    child.once('close', (code, signal) => resolve({ name, ok: code === 0, code, signal, stdout, stderr, error: null, durationMS: performance.now() - started }));
  });
}

const checks = [];
checks.push(await run('source', process.execPath, ['tools/check-source.js']));
checks.push(await run('zeroDependencies', process.execPath, ['tools/check-zero-deps.js']));
checks.push(await run('exports', process.execPath, ['--import', './tests/helpers/register-loader.mjs', 'tools/check-exports.js']));
checks.push(await run('compatibility', process.execPath, ['--import', './tests/helpers/register-loader.mjs', 'tools/check-compatibility.js']));
checks.push(await run('types', process.execPath, ['tools/check-types.js']));
checks.push(await run('tests', process.execPath, ['tools/run-tests.js']));

const benchmarks = [];
for (let round = 1; round <= benchmarkRounds; round++) {
  const result = await run(`benchmark:${round}`, process.execPath, ['--import', './tests/helpers/register-loader.mjs', 'bench/enterprise.mjs'], {
    BENCH_ITERATIONS: String(benchmarkIterations),
  });
  checks.push(result);
  if (result.ok) {
    try { benchmarks.push(JSON.parse(result.stdout)); }
    catch (error) { result.ok = false; result.error = `Benchmark JSON parse failed: ${error.message}`; }
  }
}

for (const check of checks) {
  const safeName = check.name.replaceAll(':', '-');
  await writeFile(path.join(validation, `${safeName}.stdout.txt`), check.stdout || '');
  await writeFile(path.join(validation, `${safeName}.stderr.txt`), check.stderr || '');
}

function numberMatch(text, pattern) {
  const value = pattern.exec(text || '')?.[1];
  return value == null ? null : Number(value);
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const tests = checks.find((entry) => entry.name === 'tests');
const ratios = benchmarks.map((entry) => entry?.comparisons?.contiguousWireThroughputRatio).filter(Number.isFinite);
const percentChanges = benchmarks.map((entry) => entry?.comparisons?.contiguousWirePercentChange).filter(Number.isFinite);
const summary = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  artifact: 'rawnode-rawmongo-enterprise-vnext',
  node: process.versions.node,
  platform: `${process.platform}-${process.arch}`,
  baseline: path.resolve(baseline),
  bsonEntry: path.resolve(bson),
  ok: checks.every((entry) => entry.ok),
  checks: checks.map((entry) => ({
    name: entry.name,
    ok: entry.ok,
    code: entry.code,
    signal: entry.signal,
    durationMS: entry.durationMS,
    error: entry.error,
    stdoutFile: `${entry.name.replaceAll(':', '-')}.stdout.txt`,
    stderrFile: `${entry.name.replaceAll(':', '-')}.stderr.txt`,
  })),
  tests: {
    total: numberMatch(tests?.stdout, /# tests (\d+)/),
    passed: numberMatch(tests?.stdout, /# pass (\d+)/),
    failed: numberMatch(tests?.stdout, /# fail (\d+)/),
    skipped: numberMatch(tests?.stdout, /# skipped (\d+)/),
    liveMongoExecuted: numberMatch(tests?.stdout, /# skipped (\d+)/) === 0,
  },
  benchmark: {
    rounds: benchmarks.length,
    iterationsPerRound: benchmarkIterations,
    contiguousWireThroughputRatioMedian: median(ratios),
    contiguousWirePercentChangeMedian: median(percentChanges),
    results: benchmarks,
    scope: 'in-process CPU/memory microbenchmark; not end-to-end MongoDB throughput',
  },
};

await writeFile(path.join(validation, 'VALIDATION.enterprise.json'), `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
if (!summary.ok) process.exitCode = 1;
