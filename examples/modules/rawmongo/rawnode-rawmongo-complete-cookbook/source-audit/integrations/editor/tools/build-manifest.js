#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const output = path.join(root, 'MANIFEST.json');
const excluded = new Set(['MANIFEST.json']);
const ignoredDirectories = new Set(['node_modules', '.git']);

async function walk(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && !excluded.has(relative)) files.push({ absolute, relative });
  }
  return files;
}

const entries = [];
let totalBytes = 0;
for (const file of await walk(root)) {
  const bytes = await readFile(file.absolute);
  const metadata = await stat(file.absolute);
  totalBytes += bytes.length;
  entries.push({
    path: file.relative,
    bytes: bytes.length,
    mode: `0${(metadata.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')),
  fileCount: entries.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files: entries,
};

await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${output}\n`);
