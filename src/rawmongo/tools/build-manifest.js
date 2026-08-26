#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const output = path.resolve(process.argv[3] || path.join(root, 'MANIFEST.enterprise.json'));
const ignored = new Set(['node_modules', '.git', 'coverage', path.basename(output)]);
async function walk(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}
const files = [];
let totalBytes = 0;
for (const absolute of await walk(root)) {
  const data = await readFile(absolute);
  const information = await stat(absolute);
  totalBytes += data.byteLength;
  files.push({
    path: path.relative(root, absolute).split(path.sep).join('/'),
    bytes: data.byteLength,
    mode: `0${(information.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(data).digest('hex'),
  });
}
const manifest = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  artifact: 'rawnode-rawmongo-enterprise-vnext',
  node: process.versions.node,
  platform: `${process.platform}-${process.arch}`,
  fileCount: files.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files,
};
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${output}\n`);
