#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const manifest = JSON.parse(await readFile(path.join(root, 'MANIFEST.json'), 'utf8'));
const failures = [];
let totalBytes = 0;

if (manifest.schemaVersion !== 1 || manifest.algorithm !== 'sha256' || !Array.isArray(manifest.entries)) {
  throw new Error('Unsupported or malformed RawNode payment manifest.');
}

for (const entry of manifest.entries) {
  const absolute = path.resolve(root, entry.path);
  if (!absolute.startsWith(`${root}${path.sep}`) && absolute !== root) {
    failures.push({ path: entry.path, reason: 'path escapes package root' });
    continue;
  }
  try {
    const bytes = await readFile(absolute);
    const metadata = await stat(absolute);
    const digest = createHash('sha256').update(bytes).digest('hex');
    totalBytes += bytes.length;
    if (bytes.length !== entry.bytes) failures.push({ path: entry.path, reason: `size ${bytes.length} != ${entry.bytes}` });
    if (digest !== entry.sha256) failures.push({ path: entry.path, reason: 'sha256 mismatch' });
    const mode = `0${(metadata.mode & 0o777).toString(8)}`;
    if (mode !== entry.mode) failures.push({ path: entry.path, reason: `mode ${mode} != ${entry.mode}` });
  } catch (error) {
    failures.push({ path: entry.path, reason: error?.code || error?.message || String(error) });
  }
}

if (manifest.entryCount !== manifest.entries.length) failures.push({ path: 'MANIFEST.json', reason: 'entryCount mismatch' });
if (manifest.totalBytes !== totalBytes) failures.push({ path: 'MANIFEST.json', reason: `totalBytes ${totalBytes} != ${manifest.totalBytes}` });

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure.path}: ${failure.reason}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Verified ${manifest.entries.length} manifest entries (${totalBytes} bytes): OK\n`);
}
