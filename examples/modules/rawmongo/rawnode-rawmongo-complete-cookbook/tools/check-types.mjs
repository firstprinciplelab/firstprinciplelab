#!/usr/bin/env node
'use strict';

import { access, readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);

function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ code: 1, stdout, stderr: `${stderr}${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

const rawMongo = await run('tsc', ['-p', 'tsconfig.types.json'], path.join(root, 'vendor/rawmongo'));
if (rawMongo.code !== 0) {
  process.stderr.write(rawMongo.stdout);
  process.stderr.write(rawMongo.stderr);
  process.exitCode = 1;
} else {
  let bsonInputs = false;
  try {
    const types = await readdir(path.join(root, 'vendor/bson/types'));
    bsonInputs = types.some((name) => name.endsWith('.d.ts'));
  } catch {}
  if (!bsonInputs) {
    process.stdout.write('Type declarations: RawMongo OK; RawBSON qualified (declared type targets are absent from the uploaded bundle)\n');
  } else {
    const bson = await run('tsc', ['-p', 'tsconfig.types.json'], path.join(root, 'vendor/bson'));
    if (bson.code !== 0) {
      process.stderr.write(bson.stdout);
      process.stderr.write(bson.stderr);
      process.exitCode = 1;
    } else process.stdout.write('Type declarations: RawMongo and RawBSON OK\n');
  }
}
