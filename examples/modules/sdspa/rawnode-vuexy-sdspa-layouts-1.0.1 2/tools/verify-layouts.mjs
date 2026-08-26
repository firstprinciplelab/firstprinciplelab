#!/usr/bin/env node
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output;
}

function runNode(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
}

const files = await walk(root);
const js = files.filter((file) => file.endsWith('.js') || file.endsWith('.mjs'));
const failures = [];

for (const file of js) {
  const result = await runNode(['--check', file]);
  if (result.code !== 0) failures.push({ file, stderr: result.stderr || result.stdout });
}

const required = [
  'resources/views/layouts/app.rnv',
  'resources/views/layouts/sdspa.rnv',
  'resources/views/layouts/docs.rnv',
  'resources/views/layouts/live/app.rnv',
  'resources/views/layouts/live/spa.rnv',
  'resources/views/layouts/live/sdspa.rnv',
  'resources/views/layouts/live/docs.rnv',
  'resources/assets/js/rawnode-vuexy-shell.js',
  'resources/assets/js/docs/page.js',
  'app/Services/Docs/DocsNavigation.js',
  'routes/docs.js',
  'tools/verify-route-contract.mjs',
];

for (const relative of required) {
  try { await readFile(path.join(root, relative), 'utf8'); }
  catch (error) { failures.push({ file: relative, stderr: error.message }); }
}

const routeContract = await runNode([path.join(root, 'tools/verify-route-contract.mjs')]);
if (routeContract.code !== 0) {
  failures.push({
    file: 'routes/docs.js',
    stderr: routeContract.stderr || routeContract.stdout,
  });
}

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${failure.file}\n${failure.stderr}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(routeContract.stdout);
  process.stdout.write(
    `RawNode Vuexy SDSPA layouts verified (${js.length} JS/MJS files, ${required.length} required files).\n`,
  );
}
