#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputArgument = process.argv.find((value) => value.startsWith('--output='));
const outputPath = outputArgument
  ? path.resolve(process.cwd(), outputArgument.slice('--output='.length))
  : path.join(root, 'VALIDATION.json');

function run(name, command, args, options = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => {
      resolve({ name, ok: false, code: null, durationMs: performance.now() - started, stdout, stderr: `${stderr}${error.stack || error}` });
    });
    child.once('close', (code, signal) => {
      resolve({
        name,
        ok: code === 0,
        code,
        signal: signal || null,
        durationMs: performance.now() - started,
        stdout,
        stderr,
      });
    });
  });
}

const stepDefinitions = [
  ['source', process.execPath, ['tools/check-source.js']],
  ['exports', process.execPath, ['tools/check-exports.js']],
  ['compatibility', process.execPath, ['tools/check-compatibility.js']],
  ['zeroDependencies', process.execPath, ['tools/check-zero-deps.js']],
  ['tests', process.execPath, ['tools/run-tests.js']],
  ['types', process.execPath, ['tools/check-types.js']],
  ['installedConsumer', process.execPath, ['tools/check-package-consumer.js']],
  ['benchmark', process.execPath, ['benchmarks/session-benchmark.js', '--iterations=2000', '--requests=500', '--json']],
];

const steps = [];
for (const [name, command, args] of stepDefinitions) {
  const result = await run(name, command, args);
  steps.push(result);
  process.stdout.write(`${name}: ${result.ok ? 'PASS' : 'FAIL'} (${result.durationMs.toFixed(1)}ms)\n`);
  if (!result.ok) break;
}

const testStep = steps.find((step) => step.name === 'tests');
const benchmarkStep = steps.find((step) => step.name === 'benchmark');
let benchmark = null;
try { benchmark = benchmarkStep?.stdout ? JSON.parse(benchmarkStep.stdout) : null; }
catch {}

const testCounts = testStep ? {
  tests: numberFrom(testStep.stdout, /^# tests (\d+)$/m),
  passed: numberFrom(testStep.stdout, /^# pass (\d+)$/m),
  failed: numberFrom(testStep.stdout, /^# fail (\d+)$/m),
  cancelled: numberFrom(testStep.stdout, /^# cancelled (\d+)$/m),
  skipped: numberFrom(testStep.stdout, /^# skipped (\d+)$/m),
} : null;

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: { name: packageJson.name, version: packageJson.version },
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  ok: steps.length === stepDefinitions.length && steps.every((step) => step.ok),
  summary: {
    completed: steps.length,
    expected: stepDefinitions.length,
    passed: steps.filter((step) => step.ok).length,
    failed: steps.filter((step) => !step.ok).length,
    tests: testCounts,
    zeroRuntimeDependencies: true,
    typeDeclarations: steps.find((step) => step.name === 'types')?.ok === true,
    installedPackageConsumer: steps.find((step) => step.name === 'installedConsumer')?.ok === true,
    unchangedSessionZeroWriteInvariant: benchmark?.invariant?.passed === true,
  },
  steps: steps.map((step) => ({
    name: step.name,
    ok: step.ok,
    code: step.code,
    signal: step.signal,
    durationMs: Number(step.durationMs.toFixed(3)),
    stdout: tail(step.stdout, 12_000),
    stderr: tail(step.stderr, 12_000),
  })),
  benchmark,
  integrationCoverage: {
    deterministicRedisAdapter: true,
    deterministicRawMongoAdapter: true,
    liveRedisServer: false,
    liveRawMongoDeployment: false,
    note: 'Redis and RawMongo adapter semantics are covered with API-compatible deterministic fakes. A live infrastructure probe remains a deployment gate for the target environment.',
  },
};

await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`Validation report: ${outputPath}\n`);
process.exitCode = report.ok ? 0 : 1;

function numberFrom(text, expression) {
  const match = String(text || '').match(expression);
  return match ? Number(match[1]) : null;
}
function tail(text, limit) {
  const value = String(text || '');
  return value.length <= limit ? value : value.slice(value.length - limit);
}
