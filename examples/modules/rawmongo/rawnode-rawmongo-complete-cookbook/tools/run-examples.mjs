#!/usr/bin/env node
'use strict';

import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { performance } from 'node:perf_hooks';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const exampleRoot = path.join(root, 'examples');
const entries = (await readdir(exampleRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
  .map((entry) => entry.name)
  .sort();

function run(name) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(process.execPath, [path.join(exampleRoot, name, 'index.js')], {
      cwd: root,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({
      n: Number(name.slice(0, 3)), dir: name, code: code ?? 1,
      ms: Math.round(performance.now() - started), stdout, stderr,
    }));
  });
}

const concurrency = Math.max(1, Math.min(12, Number(process.env.EXAMPLE_CONCURRENCY) || 6));
const results = new Array(entries.length);
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < entries.length) {
    const index = cursor++;
    results[index] = await run(entries[index]);
  }
}));

const failed = results.filter((entry) => entry.code !== 0);
const topologySkipped = results.filter((entry) => /"skipped"\s*:\s*true/.test(entry.stdout)).length;
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  node: process.versions.node,
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  topologySkipped,
  results,
};
await writeFile(path.join(root, 'validation-examples.json'), `${JSON.stringify(report, null, 2)}\n`);

if (failed.length) {
  for (const result of failed) process.stderr.write(`${result.dir}\n${result.stdout}\n${result.stderr}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Examples: OK (${report.passed}/${report.total}; ${topologySkipped} topology-gated skips)\n`);
}
