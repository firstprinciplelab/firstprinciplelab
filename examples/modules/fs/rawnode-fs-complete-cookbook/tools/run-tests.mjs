#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const root = process.cwd();
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd || root, stdio: 'inherit', env: { ...process.env, ...(options.env || {}) } });
    child.once('error', reject);
    child.once('exit', (code, signal) => signal ? reject(new Error(`${command} interrupted by ${signal}`)) : code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)));
  });
}
async function collect(directory, suffix) {
  const output = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile() && entry.name.endsWith(suffix)) output.push(absolute);
    }
  }
  await walk(directory);
  return output.sort();
}

const rootTests = await collect(path.join(root, 'tests'), '.test.mjs');
await run(process.execPath, ['--test', ...rootTests]);
await run(process.execPath, ['tools/run-examples.mjs']);
const appTests = await collect(path.join(root, 'applications'), '.test.js');
await run(process.execPath, ['--test', ...appTests]);
await run(process.execPath, ['tools/run-tests.mjs'], { cwd: path.join(root, 'vendor/rawnode-fs') });
process.stdout.write('Root, examples, applications, and vendor RNFS tests: OK\n');
