#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const packagePath = path.join(root, 'package.json');
const packageJson = JSON.parse(await readFile(packagePath, 'utf8'));
const output = path.join(root, 'MANIFEST.json');
const excluded = new Set(['MANIFEST.json']);
const ignoredDirectories = new Set(['node_modules', '.git', '.validation']);

async function walk(absolute, files) {
  const metadata = await stat(absolute);
  if (metadata.isFile()) {
    const relative = normalize(path.relative(root, absolute));
    if (!excluded.has(relative)) files.set(relative, absolute);
    return;
  }

  const entries = await readdir(absolute, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue;
    await walk(path.join(absolute, entry.name), files);
  }
}

const files = new Map();
files.set('package.json', packagePath);
for (const declared of packageJson.files || []) {
  const absolute = path.resolve(root, declared);
  try { await walk(absolute, files); }
  catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

const entries = [];
let totalBytes = 0;
for (const [relative, absolute] of Array.from(files.entries()).sort(([a], [b]) => a.localeCompare(b))) {
  const bytes = await readFile(absolute);
  const metadata = await stat(absolute);
  totalBytes += bytes.length;
  entries.push({
    path: relative,
    bytes: bytes.length,
    mode: `0${(metadata.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: { name: packageJson.name, version: packageJson.version },
  algorithm: 'sha256',
  entryCount: entries.length,
  totalBytes,
  entries,
};

await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
process.stdout.write(`Wrote MANIFEST.json for ${entries.length} files (${totalBytes} bytes).\n`);

function normalize(value) {
  return value.split(path.sep).join('/');
}
