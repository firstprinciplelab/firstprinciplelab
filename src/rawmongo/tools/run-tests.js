#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const files = [];
for (const directory of ['tests/enterprise', 'tests/contract', 'tests/integration']) {
  for (const name of await readdir(path.join(root, directory))) {
    if (name.endsWith('.test.mjs')) files.push(`./${directory}/${name}`);
  }
}
files.sort();
const args = ['--import', './tests/helpers/register-loader.mjs', '--test', ...files];
const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env }, stdio: 'inherit' });
child.once('error', (error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
child.once('close', (code) => { process.exitCode = code ?? 1; });
