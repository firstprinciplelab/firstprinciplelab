#!/usr/bin/env node
'use strict';
const { spawn } = require('node:child_process');
const child = spawn(process.env.TSC || 'tsc', ['--project', 'tsconfig.types.json'], { stdio: 'inherit' });
child.once('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
