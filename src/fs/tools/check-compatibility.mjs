#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as FS from '../src/fs/index.js';

const manifest = JSON.parse(await readFile(new URL('../contracts/v2-public-manifest.json', import.meta.url), 'utf8'));
for (const symbol of manifest.rootExports) assert.ok(symbol in FS, `Missing public export: ${symbol}`);
for (const signature of manifest.classes.RNFS) {
  const name = signature.slice(0, signature.indexOf('('));
  if (name === 'constructor') continue;
  assert.equal(typeof FS.RNFS.prototype[name], 'function', `RNFS.${name} is missing`);
}
for (const [alias, canonical] of Object.entries(manifest.driverAliases)) {
  assert.equal(FS.DRIVER_ALIASES[alias], canonical, `Driver alias changed: ${alias}`);
}

const fs = FS.createRNFS({
  audit: { enabled: false },
  mounts: { memory: { driver: 'memory', maxBytes: '1mb' } },
});
try {
  const written = await fs.write('memory://memory/compat.txt', 'compatibility');
  assert.equal(typeof written.hashes.sha256, 'string');
  assert.equal(await fs.getText('memory://memory/compat.txt', { maxBytes: 1024 }), 'compatibility');
  const list = await fs.list('memory://memory/');
  assert.ok(Array.isArray(list.items));
  await fs.copy('memory://memory/compat.txt', 'memory://memory/copied.txt');
  const moved = await fs.move('memory://memory/copied.txt', 'memory://memory/moved.txt');
  assert.equal(moved.copied, true);
  assert.equal(moved.sourceDeleted, true);
  assert.equal(await fs.exists('memory://memory/moved.txt'), true);
  assert.equal(typeof fs.snapshotMetrics().counters, 'object');
} finally { await fs.close(); }
process.stdout.write(`Compatibility verified across ${manifest.rootExports.length} exports, ${manifest.classes.RNFS.length} RNFS methods, and ${Object.keys(manifest.driverAliases).length} driver aliases.\n`);
