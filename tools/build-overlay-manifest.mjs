#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from './lib/files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const overlay = path.join(root, 'overlay');
const output = path.join(root, 'OVERLAY.json');
let metadata = {};
try { metadata = JSON.parse(await readFile(output, 'utf8')); } catch {}
delete metadata.files;
delete metadata.fileCount;
delete metadata.totalBytes;
delete metadata.generatedAt;

const files = [];
let totalBytes = 0;
for (const absolute of (await walk(overlay, { ignored: [] })).sort()) {
  const bytes = await readFile(absolute);
  const info = await stat(absolute);
  totalBytes += bytes.length;
  files.push({
    path: path.relative(overlay, absolute).split(path.sep).join('/'),
    bytes: bytes.length,
    mode: `0${(info.mode & 0o777).toString(8)}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
const manifest = {
  schemaVersion: 1,
  name: metadata.name || 'RawNode Console Enterprise Upgrade',
  version: metadata.version || '2.0.0',
  generatedAt: new Date().toISOString(),
  ...metadata,
  fileCount: files.length,
  totalBytes,
  hashAlgorithm: 'sha256',
  files,
};
const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
if (process.argv.includes('--verify')) {
  let existing;
  try { existing = JSON.parse(await readFile(output, 'utf8')); }
  catch { throw new Error('OVERLAY.json does not exist. Run tools/build-overlay-manifest.mjs first.'); }
  delete existing.generatedAt;
  const current = structuredClone(manifest);
  delete current.generatedAt;
  if (JSON.stringify(existing) !== JSON.stringify(current)) {
    process.stderr.write('OVERLAY.json does not match the current overlay contents.\n');
    process.exitCode = 1;
  } else process.stdout.write(`Verified ${files.length} overlay manifest entries: OK\n`);
} else {
  await writeFile(output, serialized, { mode: 0o644 });
  process.stdout.write(`Overlay manifest written: ${files.length} files, ${totalBytes} bytes\n`);
}
