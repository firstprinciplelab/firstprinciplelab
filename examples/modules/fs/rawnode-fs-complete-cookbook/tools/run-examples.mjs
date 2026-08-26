#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();
const directory = path.join(root, 'examples/fs');
const files = [];
for (const entry of await readdir(directory, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === '_shared') continue;
  const candidate = path.join(directory, entry.name, 'index.test.mjs');
  files.push(candidate);
}
files.sort();
const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: process.env });
child.once('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
