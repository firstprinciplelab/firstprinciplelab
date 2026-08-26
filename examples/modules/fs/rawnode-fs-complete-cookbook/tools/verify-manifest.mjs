#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { access, readFile, readdir, stat } from 'node:fs/promises';

const root = process.cwd();
const manifestPath = path.join(root, 'MANIFEST.json');
await access(manifestPath);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const failures = [];
let totalBytes = 0;

for (const entry of manifest.files || []) {
  const absolute = path.resolve(root, entry.path);
  if (!absolute.startsWith(`${root}${path.sep}`) && absolute !== root) {
    failures.push(`${entry.path}: escapes package root`);
    continue;
  }
  try {
    const bytes = await readFile(absolute);
    const info = await stat(absolute);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    totalBytes += bytes.length;
    if (bytes.length !== entry.bytes) failures.push(`${entry.path}: bytes ${bytes.length} != ${entry.bytes}`);
    if (sha256 !== entry.sha256) failures.push(`${entry.path}: sha256 ${sha256} != ${entry.sha256}`);
    const mode = `0${(info.mode & 0o777).toString(8)}`;
    if (mode !== entry.mode) failures.push(`${entry.path}: mode ${mode} != ${entry.mode}`);
  } catch (error) {
    failures.push(`${entry.path}: ${error?.message || error}`);
  }
}

if ((manifest.files || []).length !== manifest.fileCount) failures.push(`fileCount ${manifest.files?.length || 0} != ${manifest.fileCount}`);
if (totalBytes !== manifest.totalBytes) failures.push(`totalBytes ${totalBytes} != ${manifest.totalBytes}`);

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`Manifest: ${failure}\n`));
  process.exitCode = 1;
} else {
  process.stdout.write(`Manifest verified: ${manifest.fileCount} files, ${manifest.totalBytes} bytes, SHA-256 OK\n`);
}
