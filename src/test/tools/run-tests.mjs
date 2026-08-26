#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requested = process.argv.slice(2);
const groups = requested.length && !requested.includes('all') ? requested : ['contract', 'unit', 'integration', 'e2e'];
const files = [];
for (const group of groups) {
  const directory = path.join(root, 'tests', group);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && /\.test\.mjs$/.test(entry.name)) files.push(path.join(directory, entry.name));
  }
}
files.sort();
if (!files.length) throw new Error(`No tests found for groups: ${groups.join(', ')}`);
const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
child.once('error', (error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
child.once('close', (code) => { process.exitCode = code ?? 1; });
