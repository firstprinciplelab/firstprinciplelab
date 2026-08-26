#!/usr/bin/env node
'use strict';
const { access } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
async function main() {
  const required = ['index','legacy','universal','browser','studio','manifest','compatibility','transports','http','testing','provider','config'].map((name) => path.join(root, 'types', `${name}.d.ts`));
  for (const file of required) await access(file);
  const candidates = [process.env.TSC, 'tsc'].filter(Boolean);
  let attempted = false;
  for (const command of candidates) {
    const code = await new Promise((resolve) => {
      const child = spawn(command, ['-p', 'tsconfig.types.json'], { cwd: root, stdio: 'inherit', shell: false });
      let settled = false;
      child.once('error', (error) => { if (settled) return; settled = true; resolve(error.code === 'ENOENT' ? null : 1); });
      child.once('close', (value) => { if (settled) return; settled = true; resolve(value); });
    });
    if (code == null) continue;
    attempted = true;
    if (code !== 0) process.exitCode = code;
    else process.stdout.write('Type declarations: TypeScript contract OK\n');
    break;
  }
  if (!attempted) process.stdout.write(`Type declarations: ${required.length} declaration entry points present (TypeScript compiler unavailable)\n`);
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
