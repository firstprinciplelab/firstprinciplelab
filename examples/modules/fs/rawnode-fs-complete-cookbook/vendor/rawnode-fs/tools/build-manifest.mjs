#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const output = path.join(root, 'MANIFEST.json');
const ignored = new Set(['node_modules', '.git', 'coverage', 'MANIFEST.json', '.rawnode']);
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

async function collect(absolute, files) {
  const info = await stat(absolute);
  if (info.isFile()) { if (!ignored.has(path.basename(absolute))) files.add(absolute); return; }
  if (!info.isDirectory()) return;
  const entries = await readdir(absolute, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    await collect(path.join(absolute, entry.name), files);
  }
}

const files = new Set([path.join(root, 'package.json')]);
for (const declared of packageJson.files || []) {
  const absolute = path.resolve(root, declared);
  try { await collect(absolute, files); }
  catch (error) { if (error?.code === 'ENOENT') throw new Error(`Declared package file does not exist: ${declared}`); throw error; }
}
const entries = [];
let totalBytes = 0;
for (const absolute of [...files].sort()) {
  const data = await readFile(absolute);
  const info = await stat(absolute);
  totalBytes += data.length;
  entries.push({
    path: path.relative(root, absolute).split(path.sep).join('/'),
    bytes: data.length,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(data).digest('hex'),
  });
}
const manifest = {
  schemaVersion: 1,
  scope: 'npm-distribution',
  generatedAt: new Date().toISOString(),
  package: { name: packageJson.name, version: packageJson.version },
  fileCount: entries.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files: entries,
};
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o644 });
process.stdout.write(`Manifest written: ${entries.length} files, ${totalBytes} bytes\n`);
