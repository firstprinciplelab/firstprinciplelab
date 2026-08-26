#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { performance } from 'node:perf_hooks';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const commands = [
  ['source', process.execPath, ['tools/check-source.mjs']],
  ['imports', process.execPath, ['tools/check-imports.mjs']],
  ['surface', process.execPath, ['tools/check-package-surface.mjs']],
  ['zeroDependencies', process.execPath, ['tools/check-zero-deps.mjs']],
  ['types', process.execPath, ['tools/check-types.mjs']],
  ['offlineTests', process.execPath, ['--test', 'tests/offline/*.test.mjs'], { shell: true }],
  ['examples', process.execPath, ['tools/run-examples.mjs']],
  ['integrationTests', process.execPath, ['--test', 'tests/integration/*.test.mjs'], { shell: true }],
];

function run(label, command, args, options = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      shell: options.shell === true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; process.stdout.write(chunk); });
    child.stderr.on('data', (chunk) => { stderr += chunk; process.stderr.write(chunk); });
    child.once('close', (code) => resolve({ label, code: code ?? 1, durationMs: Math.round(performance.now() - started), stdout, stderr }));
  });
}

const results = [];
for (const [label, command, args, options] of commands) {
  const result = await run(label, command, args, options);
  results.push(result);
  if (result.code !== 0) break;
}
const ok = results.length === commands.length && results.every((entry) => entry.code === 0);
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  ok,
  node: process.versions.node,
  platform: process.platform,
  architecture: process.arch,
  topology: {
    uriConfigured: Boolean(process.env.RAWMONGO_INTEGRATION_URI || process.env.MONGO_URI),
    replicaSetUriConfigured: Boolean(process.env.RAWMONGO_REPLICA_SET_URI),
    tlsUriConfigured: Boolean(process.env.RAWMONGO_TLS_URI),
    authenticatedUriConfigured: Boolean(process.env.RAWMONGO_AUTH_URI),
    shardedUriConfigured: Boolean(process.env.RAWMONGO_SHARDED_URI),
  },
  results,
};
await writeFile(path.join(root, 'VALIDATION_REPORT.json'), `${JSON.stringify(report, null, 2)}\n`);
if (!ok) process.exitCode = 1;
else process.stdout.write('Complete validation: OK\n');
