#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const installer = path.join(directory, 'install.mjs');
const args = process.argv.slice(2);
const child = spawn(process.execPath, [installer, ...args, '--verify-only'], {
  stdio: 'inherit',
});
child.once('error', (error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
child.once('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
