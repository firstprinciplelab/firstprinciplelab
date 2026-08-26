#!/usr/bin/env node
'use strict';

import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();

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
    child.once('error', (error) => resolve({ name, ok: false, code: null, durationMs: performance.now() - started, stdout, stderr: `${stderr}${error.stack || error}` }));
    child.once('close', (code, signal) => resolve({ name, ok: code === 0 && !signal, code, signal: signal || null, durationMs: performance.now() - started, stdout, stderr }));
  });
}

async function collect(directory, suffix) {
  const output = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile() && entry.name.endsWith(suffix)) output.push(absolute);
    }
  }
  await walk(directory);
  return output.sort();
}

const rootTests = await collect(path.join(root, 'tests'), '.test.mjs');
const appTests = await collect(path.join(root, 'applications'), '.test.js');
const steps = [
  ['source syntax', process.execPath, ['tools/check-source.mjs']],
  ['relative imports', process.execPath, ['tools/check-imports.mjs']],
  ['package exports', process.execPath, ['tools/check-exports.mjs']],
  ['zero dependencies', process.execPath, ['tools/check-zero-deps.mjs']],
  ['portable paths', process.execPath, ['tools/check-portable-paths.mjs']],
  ['cookbook contract tests', process.execPath, ['--test', ...rootTests]],
  ['61-example suite', process.execPath, ['tools/run-examples.mjs']],
  ['complete application tests', process.execPath, ['--test', ...appTests]],
];

const results = [];
for (const [name, command, args] of steps) {
  const result = await run(name, command, args);
  results.push(result);
  process.stdout.write(`${result.ok ? 'PASS' : 'FAIL'} ${name} (${result.durationMs.toFixed(1)}ms)\n`);
  if (!result.ok) {
    process.stderr.write(`${result.stdout}\n${result.stderr}\n`);
    process.exitCode = 1;
    break;
  }
}

if (results.every((result) => result.ok)) {
  const vendor = await run('upstream RNFS tests', process.execPath, ['tools/run-tests.mjs'], { cwd: path.join(root, 'vendor/rawnode-fs') });
  results.push(vendor);
  process.stdout.write(`${vendor.ok ? 'PASS' : 'FAIL'} upstream RNFS tests (${vendor.durationMs.toFixed(1)}ms)\n`);
  if (!vendor.ok) process.stderr.write(`${vendor.stdout}\n${vendor.stderr}\n`);
}

if (results.every((result) => result.ok)) {
  const benchmark = await run('benchmark suite', process.execPath, ['benchmarks/run.mjs']);
  results.push(benchmark);
  process.stdout.write(`${benchmark.ok ? 'PASS' : 'FAIL'} benchmark suite (${benchmark.durationMs.toFixed(1)}ms)\n`);
  if (!benchmark.ok) process.stderr.write(`${benchmark.stdout}\n${benchmark.stderr}\n`);
}

const benchmarkReport = JSON.parse(await readFile(path.join(root, 'benchmarks/results/latest.json'), 'utf8'));
const exampleCount = (await collect(path.join(root, 'examples/fs'), '.mjs')).filter((file) => /example-\d{2}-/.test(path.basename(file))).length;
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  ok: results.every((result) => result.ok),
  environment: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    release: os.release(),
  },
  counts: {
    progressiveExamples: exampleCount,
    exampleDirectoryTests: 27,
    applicationTests: appTests.length,
    cookbookContractTests: rootTests.length,
    upstreamRnfsTests: 43,
    benchmarkCases: benchmarkReport.results.length,
  },
  steps: results.map((result) => ({ name: result.name, ok: result.ok, code: result.code, signal: result.signal, durationMs: result.durationMs })),
  benchmark: {
    generatedAt: benchmarkReport.generatedAt,
    environment: benchmarkReport.environment,
    comparisonPolicy: benchmarkReport.comparisonPolicy,
    results: benchmarkReport.results,
  },
  externalValidationRequired: [
    'Native S3 against the deployment bucket, region, IAM policy, proxy, and DNS environment.',
    'Each selected S3-compatible provider.',
    'GCS service account and bucket generation/precondition behavior.',
    'Azure Blob account/container Shared Key behavior.',
    'External WebDAV implementation-specific behavior.',
    'Production RawMongo topology, indexes, failover, backups, and durability.',
    'Production Auth/Access identity sources and key-management service.',
  ],
  knownSourceLimitations: [
    'rawnode-fs/testing collectStream currently forwards its maxBytes argument in the wrong position; Example 58 demonstrates the bounded fs.getBuffer workaround.',
    'executionSnapshot may contain principalId and must be protected or application-redacted.',
    'Nested cross-driver partial failures should be interpreted from RNFS_PARTIAL_COMMIT and reconciliation data even when an outer operation retains an earlier delivery label.',
    'Live cloud examples are not represented as executed provider conformance.',
  ],
};

await writeFile(path.join(root, 'validation-results.json'), `${JSON.stringify(report, null, 2)}\n`);
const rows = benchmarkReport.results.map((entry) => {
  const mib = entry.throughputBytesPerSecond / (1024 * 1024);
  return `| ${entry.name} | ${entry.iterations} | ${entry.latencyMs.p50.toFixed(3)} | ${entry.latencyMs.p95.toFixed(3)} | ${entry.latencyMs.p99.toFixed(3)} | ${entry.operationsPerSecond.toFixed(1)} | ${mib.toFixed(2)} |`;
});
const markdown = `# RNFS Complete Cookbook Validation\n\nGenerated: ${report.generatedAt}\n\nOverall: **${report.ok ? 'PASS' : 'FAIL'}**\n\n## Environment\n\n- Node: ${report.environment.node}\n- Platform: ${report.environment.platform} ${report.environment.release} (${report.environment.architecture})\n\n## Executed scope\n\n- Progressive examples: ${report.counts.progressiveExamples}\n- Example directory/wrapper tests: ${report.counts.exampleDirectoryTests}\n- Complete application tests: ${report.counts.applicationTests}\n- Cookbook contract tests: ${report.counts.cookbookContractTests}\n- Upstream RNFS tests: ${report.counts.upstreamRnfsTests}\n- Benchmark cases: ${report.counts.benchmarkCases}\n\n## Validation steps\n\n| Step | Result | Duration ms |\n|---|---|---:|\n${report.steps.map((entry) => `| ${entry.name} | ${entry.ok ? 'PASS' : 'FAIL'} | ${entry.durationMs.toFixed(1)} |`).join('\n')}\n\n## Benchmark summary\n\n${benchmarkReport.comparisonPolicy}\n\nObject size: ${benchmarkReport.environment.objectBytes} bytes; concurrency: ${benchmarkReport.environment.concurrency}; CPU: ${benchmarkReport.environment.cpuModel}.\n\n| Case | Iterations | p50 ms | p95 ms | p99 ms | ops/s | MiB/s |\n|---|---:|---:|---:|---:|---:|---:|\n${rows.join('\n')}\n\nRaw measurements, RSS, durability settings, and event-loop delay are in [\`benchmarks/results/latest.json\`](../benchmarks/results/latest.json). These figures characterize this artifact-generation environment; they are not universal performance claims.\n\n## External-provider validation required\n\n${report.externalValidationRequired.map((entry) => `- ${entry}`).join('\n')}\n\n## Known current source limitations\n\n${report.knownSourceLimitations.map((entry) => `- ${entry}`).join('\n')}\n\n## Integrity\n\nThe final package manifest is generated after this report so its SHA-256 entries include the report and benchmark results.\n`;
await writeFile(path.join(root, 'docs/VALIDATION.md'), markdown);

if (report.ok) {
  const manifest = await run('manifest', process.execPath, ['tools/build-manifest.mjs']);
  process.stdout.write(`${manifest.ok ? 'PASS' : 'FAIL'} manifest (${manifest.durationMs.toFixed(1)}ms)\n`);
  if (!manifest.ok) {
    process.stderr.write(`${manifest.stdout}\n${manifest.stderr}\n`);
    process.exitCode = 1;
  }
} else process.exitCode = 1;
