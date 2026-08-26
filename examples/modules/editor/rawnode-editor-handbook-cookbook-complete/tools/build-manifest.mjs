#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'MANIFEST.json');
const checksumsPath = path.join(root, 'SHA256SUMS.txt');
const ignoredDirectories = new Set(['.git', 'node_modules', 'coverage']);
const excluded = new Set(['MANIFEST.json', 'SHA256SUMS.txt']);

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && !excluded.has(relative) && !entry.name.endsWith('.zip')) output.push({ absolute, relative });
  }
  return output;
}

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const files = [];
let totalBytes = 0;
for (const item of await walk(root)) {
  const bytes = await readFile(item.absolute);
  const metadata = await stat(item.absolute);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  totalBytes += bytes.length;
  files.push({
    path: item.relative,
    bytes: bytes.length,
    mode: `0${(metadata.mode & 0o777).toString(8)}`,
    sha256,
  });
}

const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: {
    name: packageJson.name,
    version: packageJson.version,
    description: packageJson.description,
    zeroDependencies: ['dependencies', 'optionalDependencies', 'peerDependencies']
      .every((key) => Object.keys(packageJson[key] || {}).length === 0),
  },
  fileCount: files.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files,
};

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
await writeFile(checksumsPath, `${files.map((file) => `${file.sha256}  ${file.path}`).join('\n')}\n`, 'utf8');
process.stdout.write(`${JSON.stringify({ manifest: manifestPath, checksums: checksumsPath, fileCount: files.length, totalBytes }, null, 2)}\n`);
