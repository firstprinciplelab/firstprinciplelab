#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const releaseRoot = path.resolve(scriptDir, '..');
const overlayRoot = path.join(releaseRoot, 'framework-overlay');
const targetRoot = path.resolve(process.argv[2] || process.cwd());

const managed = [
  'config/http.js',
  'src/http/Response.js',
  'src/http/config/http.js',
  'src/http/index.js',
  'src/http/middleware/StaticFileMiddleware.js',
  'src/http/providers/HttpServiceProvider.js',
  'src/http/support/ResponseListenerBudget.js',
  'tests/http/response-listener-budget.test.js',
];

async function sha256(file) {
  const bytes = await readFile(file);
  return createHash('sha256').update(bytes).digest('hex');
}

function run(command, args, cwd = targetRoot) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(' ')} failed (${code})\n${stdout}\n${stderr}`));
    });
  });
}

const hashes = [];
for (const relative of managed) {
  const expected = path.join(overlayRoot, relative);
  const actual = path.join(targetRoot, relative);
  await access(expected);
  await access(actual);
  const expectedHash = await sha256(expected);
  const actualHash = await sha256(actual);
  if (expectedHash !== actualHash) throw new Error(`Installed file differs from overlay: ${relative}`);
  hashes.push({ path: relative, sha256: actualHash });
}

const syntaxFiles = managed.filter((file) => file.endsWith('.js'));
for (const relative of syntaxFiles) await run(process.execPath, ['--check', relative]);
const tests = await run(process.execPath, ['--test', 'tests/http/response-listener-budget.test.js']);

const result = {
  ok: true,
  targetRoot,
  files: hashes,
  syntaxChecked: syntaxFiles.length,
  tests: tests.stdout.trim(),
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);