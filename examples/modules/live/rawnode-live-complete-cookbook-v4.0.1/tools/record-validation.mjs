#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const validation = path.join(root, 'validation');
await mkdir(validation, { recursive: true });

const jsonSteps = [
  ['syntax.json', process.execPath, ['tools/check-source.mjs']],
  ['relative-imports.json', process.execPath, ['tools/check-relative-imports.mjs']],
  ['active-imports.json', process.execPath, ['tools/check-active-imports.mjs']],
  ['types.json', process.execPath, ['tools/check-types.mjs']],
  ['api-inventory-build.json', process.execPath, ['tools/build-api-inventory.mjs']],
  ['api-reference.json', process.execPath, ['tools/check-api-reference.mjs']],
  ['error-inventory-build.json', process.execPath, ['tools/build-error-inventory.mjs']],
  ['error-reference.json', process.execPath, ['tools/check-error-reference.mjs']],
  ['event-inventory-build.json', process.execPath, ['tools/build-event-inventory.mjs']],
  ['event-reference.json', process.execPath, ['tools/check-event-reference.mjs']],
  ['command-inventory-build.json', process.execPath, ['tools/build-command-inventory.mjs']],
  ['command-reference.json', process.execPath, ['tools/check-command-reference.mjs']],
  ['import-map.json', process.execPath, ['tools/check-importmap.mjs']],
  ['asset-publication.json', process.execPath, ['tools/verify-asset-publication.mjs']],
  ['documentation.json', process.execPath, ['tools/check-documentation.mjs']],
];

for (const [output, command, args] of jsonSteps) {
  const result = await run(command, args);
  await writeFile(path.join(validation, output), normalizeJsonOutput(result.stdout));
  if (result.stderr) await writeFile(path.join(validation, `${output}.stderr.log`), result.stderr);
}

const tests = await run(process.execPath, ['tools/run-tests.mjs']);
await writeFile(path.join(validation, 'tests.tap'), tests.stdout);
if (tests.stderr) await writeFile(path.join(validation, 'tests.stderr.log'), tests.stderr);

const benchmarks = await run(process.execPath, ['--expose-gc', 'benchmarks/run.mjs']);
await writeFile(path.join(validation, 'benchmarks.json'), normalizeJsonOutput(benchmarks.stdout));
if (benchmarks.stderr) await writeFile(path.join(validation, 'benchmarks.stderr.log'), benchmarks.stderr);

const benchmarkCheck = await run(process.execPath, ['tools/check-benchmark-evidence.mjs']);
await writeFile(path.join(validation, 'benchmark-evidence.json'), normalizeJsonOutput(benchmarkCheck.stdout));

await run(process.execPath, ['tools/build-validation-summary.mjs'], { inherit: true });
await run(process.execPath, ['tools/render-benchmark-report.mjs'], { inherit: true });
await run(process.execPath, ['tools/render-validation-evidence.mjs'], { inherit: true });
process.stdout.write(`${JSON.stringify({ ok: true, output: 'validation/', benchmarks: true, tests: true })}\n`);

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env: process.env, stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
    if (options.inherit) {
      child.once('error', reject);
      child.once('close', (code) => code === 0 ? resolve({ stdout: '', stderr: '' }) : reject(new Error(`${command} ${args.join(' ')} failed (${code})`)));
      return;
    }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`)));
  });
}

function normalizeJsonOutput(output) {
  const text = String(output || '').trim();
  const parsed = JSON.parse(text);
  return `${JSON.stringify(parsed, null, 2)}\n`;
}
