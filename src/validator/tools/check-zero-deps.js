#!/usr/bin/env node
'use strict';
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
async function main() {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const fields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
  const violations = fields.filter((field) => pkg[field] && Object.keys(pkg[field]).length > 0);
  if (violations.length) { process.stderr.write(`Zero-dependency contract violated by: ${violations.join(', ')}\n`); process.exitCode = 2; }
  else process.stdout.write('Zero-dependency contract: OK\n');
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });
