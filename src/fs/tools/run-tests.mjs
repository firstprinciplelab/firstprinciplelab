#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
const root = process.cwd();
const files = [];
async function collect(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute);
    else if (entry.isFile() && entry.name.endsWith('.test.js')) files.push(absolute);
  }
}
await collect(path.join(root, 'tests'));
files.sort();
if (!files.length) throw new Error('No RNFS tests discovered.');
const child = spawn(process.execPath, ['--test', ...files], { stdio: 'inherit' });
child.once('error', (error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
child.once('close', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
