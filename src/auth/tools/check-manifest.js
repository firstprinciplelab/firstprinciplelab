#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'MANIFEST.json'), 'utf8'));
if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.files)) throw new Error('MANIFEST.json is invalid.');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json']);
const actualFiles = [];
await walk(root);
actualFiles.sort();
const expectedFiles = manifest.files.map((entry) => entry.path).sort();
const failures = [];
if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
  const actual = new Set(actualFiles); const expected = new Set(expectedFiles);
  for (const file of expected) if (!actual.has(file)) failures.push(`${file}: missing`);
  for (const file of actual) if (!expected.has(file)) failures.push(`${file}: unmanifested`);
}
let bytes = 0;
for (const entry of manifest.files) {
  const absolute = path.join(root, safeRelative(entry.path));
  const data = await readFile(absolute);
  const info = await lstat(absolute);
  const digest = createHash('sha256').update(data).digest('hex');
  bytes += data.length;
  if (!info.isFile() || info.isSymbolicLink()) failures.push(`${entry.path}: not a regular file`);
  if (data.length !== entry.bytes) failures.push(`${entry.path}: byte count changed`);
  if (digest !== entry.sha256) failures.push(`${entry.path}: digest changed`);
  if (`0${(info.mode & 0o777).toString(8)}` !== entry.mode) failures.push(`${entry.path}: mode changed`);
}
if (bytes !== manifest.totalBytes) failures.push(`total bytes changed: expected ${manifest.totalBytes}, actual ${bytes}`);
if (manifest.fileCount !== manifest.files.length) failures.push('manifest fileCount is inconsistent');
if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Package manifest verified: ${manifest.fileCount} files, ${manifest.totalBytes} bytes\n`);
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed: ${absolute}`);
    if (entry.isDirectory()) await walk(absolute);
    else if (entry.isFile()) actualFiles.push(path.relative(root, absolute).split(path.sep).join('/'));
  }
}
function safeRelative(value) {
  const normalized = String(value || '').replaceAll('\\', '/');
  const parts = normalized.split('/');
  if (!normalized || normalized.startsWith('/') || parts.some((part) => !part || part === '.' || part === '..')) throw new Error(`Unsafe manifest path: ${value}`);
  return parts.join(path.sep);
}
