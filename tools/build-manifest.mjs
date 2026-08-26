#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists, walk } from './lib/files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'MANIFEST.json');
const excluded = new Set(['MANIFEST.json', 'SHA256SUMS.txt']);
const files = (await walk(root, {
  ignored: ['.git', 'node_modules', '.rawnode'],
  filter: (file) => !excluded.has(path.basename(file)) && !/\.(?:zip|tar|tgz)$/.test(file),
})).sort();
const entries = [];
let totalBytes = 0;
for (const absolute of files) {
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
const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  package: { name: pkg.name, version: pkg.version },
  fileCount: entries.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files: entries,
};
const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
if (process.argv.includes('--verify')) {
  if (!(await exists(output))) throw new Error('MANIFEST.json does not exist. Run the manifest command first.');
  const existing = JSON.parse(await readFile(output, 'utf8'));
  delete existing.generatedAt;
  const current = structuredClone(manifest);
  delete current.generatedAt;
  if (JSON.stringify(existing) !== JSON.stringify(current)) {
    process.stderr.write('MANIFEST.json does not match the current package contents.\n');
    process.exitCode = 1;
  } else process.stdout.write(`Verified ${entries.length} manifest entries: OK\n`);
} else {
  await writeFile(output, serialized, { mode: 0o644 });
  process.stdout.write(`Manifest written: ${entries.length} files, ${totalBytes} bytes\n`);
}
