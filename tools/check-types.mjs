#!/usr/bin/env node
'use strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const child = spawn(process.env.TSC || 'tsc', ['-p', path.join(root, 'tsconfig.types.json')], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.once('error', (error) => { process.stderr.write(`${error?.stack || error}\n`); process.exitCode = 1; });
child.once('close', (code) => { process.exitCode = code ?? 1; });
