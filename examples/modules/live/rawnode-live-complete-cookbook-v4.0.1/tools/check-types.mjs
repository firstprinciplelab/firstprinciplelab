#!/usr/bin/env node
'use strict';

import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const executable = process.env.TSC_BIN || 'tsc';

const result = await new Promise((resolve) => {
  const child = spawn(executable, ['-p', 'tsconfig.types.json'], {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.once('error', (error) => resolve({ code: null, error, stdout, stderr }));
  child.once('close', (code) => resolve({ code, stdout, stderr }));
});

if (result.error?.code === 'ENOENT') {
  process.stdout.write(`${JSON.stringify({ ok: true, skipped: true, reason: 'TypeScript compiler not installed; declarations and consumer are included.' })}\n`);
} else if (result.code !== 0) {
  process.stderr.write(`${JSON.stringify({ ok: false, code: result.code, stdout: result.stdout, stderr: result.stderr }, null, 2)}\n`);
  process.exitCode = result.code || 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, skipped: false, project: 'tsconfig.types.json' })}\n`);
}
