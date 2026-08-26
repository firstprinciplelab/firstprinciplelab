#!/usr/bin/env node
'use strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
let checked = 0;
const failures = [];
for (const [name, definition] of Object.entries(pkg.exports || {})) {
  if (name === './package.json') { JSON.parse(await readFile(path.join(root, definition), 'utf8')); checked++; continue; }
  const target = typeof definition === 'string' ? definition : definition.import || definition.default;
  if (!target) { failures.push({ name, error: new Error('No ESM export target') }); continue; }
  try { await import(pathToFileURL(path.join(root, target)).href); checked++; }
  catch (error) { failures.push({ name, error }); }
}
if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure.name}: ${failure.error?.stack || failure.error}\n`);
  process.exitCode = 1;
} else process.stdout.write(`Verified ${checked} package export targets\n`);
