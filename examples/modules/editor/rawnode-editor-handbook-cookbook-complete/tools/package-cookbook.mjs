#!/usr/bin/env node
'use strict';

import { rm } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parent = path.dirname(root);
const basename = path.basename(root);
const output = path.resolve(process.argv[2] || path.join(parent, `${basename}.zip`));

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => code === 0
      ? resolve({ stdout, stderr })
      : reject(new Error(`${command} failed with exit code ${code}.\n${stdout}\n${stderr}`)));
  });
}

await rm(output, { force: true });
await run('zip', ['-q', '-r', '-9', output, basename, '-x', `${basename}/*.zip`], parent);
process.stdout.write(`${output}\n`);
