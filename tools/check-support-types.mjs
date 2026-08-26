#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const project = path.join(root, 'types/support/tsconfig.json');
const command = process.env.TSC || 'tsc';
const child = spawn(command, ['--project', project], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.once('error', (error) => {
  process.stderr.write(`[RawNode Support types] ${error.message}\n`);
  process.exitCode = 1;
});
child.once('close', (code) => { process.exitCode = code ?? 1; });
