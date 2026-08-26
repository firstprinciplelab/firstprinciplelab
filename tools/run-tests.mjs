#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from './lib/files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  ...await walk(path.join(root, 'tests'), { filter: (file) => file.endsWith('.test.js') }),
  ...await walk(path.join(root, 'overlay', 'src', 'console', 'testing'), { optional: true, filter: (file) => file.endsWith('.test.js') }),
].sort();
if (!files.length) throw new Error('No console tests were discovered.');
const child = spawn(process.execPath, ['--test', ...files], { cwd: root, env: process.env, stdio: 'inherit' });
child.once('error', (error) => { process.stderr.write(`${error?.stack || error}\n`); process.exitCode = 1; });
child.once('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
