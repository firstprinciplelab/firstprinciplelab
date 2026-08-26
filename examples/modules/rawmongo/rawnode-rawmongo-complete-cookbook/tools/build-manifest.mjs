#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const ignored = new Set(['.git', 'node_modules', 'MANIFEST.json', 'SHA256SUMS.txt']);

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output;
}

const files = [];
let totalBytes = 0;
for (const absolute of await walk(root)) {
  const bytes = await readFile(absolute);
  const info = await stat(absolute);
  const relative = path.relative(root, absolute).split(path.sep).join('/');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  files.push({ path: relative, bytes: bytes.length, mode: `0${(info.mode & 0o777).toString(8)}`, sha256 });
  totalBytes += bytes.length;
}
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: { name: pkg.name, version: pkg.version },
  node: process.versions.node,
  hashAlgorithm: 'sha256',
  fileCount: files.length,
  totalBytes,
  files,
};
await writeFile(path.join(root, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(path.join(root, 'SHA256SUMS.txt'), `${files.map((entry) => `${entry.sha256}  ${entry.path}`).join('\n')}\n`);
process.stdout.write(`Manifest: ${files.length} files, ${totalBytes} bytes\n`);
