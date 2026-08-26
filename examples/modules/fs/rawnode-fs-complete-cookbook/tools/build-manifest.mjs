#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';

const root = process.cwd();
const output = path.join(root, 'MANIFEST.json');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json']);
async function walk(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignored.has(entry.name) || entry.name.endsWith('.zip') || entry.name.endsWith('.tgz')) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}
const entries = [];
let totalBytes = 0;
for (const absolute of await walk(root)) {
  const bytes = await readFile(absolute);
  const info = await stat(absolute);
  totalBytes += bytes.length;
  entries.push({
    path: path.relative(root, absolute).split(path.sep).join('/'),
    bytes: bytes.length,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const manifest = { schemaVersion: 1, generatedAt: new Date().toISOString(), package: { name: pkg.name, version: pkg.version }, fileCount: entries.length, totalBytes, hashAlgorithm: 'sha256', files: entries };
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Manifest written: ${entries.length} files, ${totalBytes} bytes\n`);
