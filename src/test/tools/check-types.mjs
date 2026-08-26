#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const executable = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
const child = spawn(executable, ['-p', 'tsconfig.types.json', '--pretty', 'false'], { cwd: root, stdio: 'inherit' });
child.once('error', (error) => {
  process.stderr.write(`Type declaration gate could not start TypeScript: ${error.message}\n`);
  process.exitCode = 1;
});
child.once('close', (code) => {
  if (code === 0) process.stdout.write('Type declaration gate: consumer project passed strict checking.\n');
  process.exitCode = code ?? 1;
});
