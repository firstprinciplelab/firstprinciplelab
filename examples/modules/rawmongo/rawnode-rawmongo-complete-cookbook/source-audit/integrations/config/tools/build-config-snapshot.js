#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'generate-snapshot.js');
const args = [
  script,
  '--root', root,
  '--env', process.env.APP_ENV || process.env.NODE_ENV || 'production',
  '--out', path.join(root, 'config', '.compiled-snapshot.mjs'),
  '--format', 'mjs',
  '--strict', 'true',
  '--redact', 'true',
  ...process.argv.slice(2),
];

const child = spawn(process.execPath, args, { cwd: root, env: process.env, stdio: 'inherit' });
child.once('error', (error) => {
  process.stderr.write(`[rawnode-config] could not start snapshot generator: ${error.message}\n`);
  process.exitCode = 1;
});
child.once('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
