#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', 'fixtures', '_generated']);
const extensions = new Set(['.js', '.mjs', '.cjs']);
const pattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

async function exists(file) { try { await access(file, fsConstants.F_OK); return true; } catch { return false; } }
async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}
async function resolveRelative(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base) ? [base] : [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, path.join(base, 'index.js'), path.join(base, 'index.mjs'), path.join(base, 'index.cjs')];
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

const failures = [];
const files = (await walk(root)).sort();
for (const file of files) {
  const source = await readFile(file, 'utf8');
  pattern.lastIndex = 0;
  for (let match; (match = pattern.exec(source));) {
    const specifier = match[1];
    if (specifier.startsWith('.') && !await resolveRelative(file, specifier)) failures.push(`${path.relative(root, file)} -> ${specifier}`);
  }
}

for (const entry of [
  'examples/fs/00-api-surface/example-01-public-api.mjs',
  'applications/public-media-library/bootstrap/app.js',
  'applications/enterprise-storage-vault/bootstrap/app.js',
  'vendor/rawnode-fs/src/fs/index.js',
]) {
  try { await import(`${pathToFileURL(path.join(root, entry)).href}?check=${Date.now()}`); }
  catch (error) { failures.push(`${entry}: ${error?.stack || error}`); }
}

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated relative imports across ${files.length} JavaScript files and key executable entrypoints: OK\n`);
