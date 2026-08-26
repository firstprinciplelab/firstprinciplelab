#!/usr/bin/env node
'use strict';
import { spawn } from 'node:child_process';
const command = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
const child = spawn(command, ['-p', 'tsconfig.types.json'], { stdio: 'inherit' });
child.on('error', (error) => {
  if (error.code === 'ENOENT') {
    process.stdout.write('TypeScript compiler not installed; declarations are still shipped and CI may supply tsc.\n');
    process.exitCode = 0;
  } else {
    process.stderr.write(`${error.stack || error}\n`);
    process.exitCode = 1;
  }
});
child.on('exit', (code) => { if (code != null) process.exitCode = code; });
