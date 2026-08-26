#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignored = new Set(['node_modules', '.git', '_extracted-view']);

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && /\.(?:js|mjs)$/.test(entry.name)) output.push(absolute);
  }
  return output;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || root,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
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

const files = await walk(root);
for (const file of files) await run(process.execPath, ['--check', file]);

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  if (Object.keys(packageJson[field] || {}).length) throw new Error(`Zero-dependency violation in ${field}`);
}

const configModule = await import(pathToFileURL(path.join(root, 'config/importmap.js')).href);
const managerModule = await import(pathToFileURL(path.join(root, 'src/view/importmap/index.js')).href);
const manager = new managerModule.ImportMapManager(configModule.default);
try {
  const report = manager.doctor({ require: ['#ws', '#reactivity'] });
  if (!report.ok) throw new Error(`Import-map doctor failed: ${JSON.stringify(report.issues)}`);
  if (manager.resolve('#ws') !== '/assets/js/rawnode-ws/client/index.js') {
    throw new Error("'#ws' does not resolve to the RawSocketClient browser entry");
  }
} finally {
  manager.close();
}

const provider = await readFile(path.join(root, 'src/foundation/providers/ViewServiceProvider.js'), 'utf8');
for (const contract of [
  "ImportMapManager",
  "view.importmap",
  "importmap_preload",
  "importmap: (args)",
  "_handleImportMap",
  "registerImportMapCommands",
]) {
  if (!provider.includes(contract)) throw new Error(`Provider contract missing: ${contract}`);
}

for (const required of [
  'config/importmap.js',
  'src/view/index.js',
  'src/view/ViewServiceProvider.js',
  'src/view/importmap/ImportMapManager.js',
  'src/view/importmap/ImportMapPolicy.js',
  'src/view/importmap/index.d.ts',
  'docs/browser-import-maps.md',
]) {
  await access(path.join(root, required));
}

const tests = await run(process.execPath, ['--test', 'tests/*.test.js']);
process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
process.stdout.write('Zero-dependency contract: OK\n');
process.stdout.write('Import-map doctor: OK\n');
process.stdout.write(tests.stdout);
