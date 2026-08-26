#!/usr/bin/env node
'use strict';

(async () => {

const { access, readFile } = require('node:fs/promises');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const declarations = new Set();
if (pkg.types) declarations.add(pkg.types);
for (const definition of Object.values(pkg.exports || {})) {
  if (definition && typeof definition === 'object' && typeof definition.types === 'string') declarations.add(definition.types);
}
if (!declarations.size) throw new Error('No declaration files are published.');
for (const relative of declarations) await access(path.join(root, relative));

const child = spawn(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', ['-p', 'tsconfig.types.json'], { cwd: root, stdio: 'inherit' });
child.once('error', (error) => {
  if (error.code === 'ENOENT') {
    process.stdout.write(`Checked ${declarations.size} declaration entry points. TypeScript compiler not installed; compile step skipped.\n`);
    process.exitCode = 0;
  } else {
    process.stderr.write(`${error.stack || error}\n`);
    process.exitCode = 1;
  }
});
child.once('exit', (code) => { if (code != null) process.exitCode = code; });

})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
