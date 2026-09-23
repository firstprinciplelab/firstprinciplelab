#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const versionIndex = process.argv.indexOf('--version');
const versionId = versionIndex >= 0 ? process.argv[versionIndex + 1] : null;
if (!versionId) {
  console.error('Usage: node scripts/file-integrity-probe.mjs --version <version-id>');
  process.exit(2);
}
const runtime = await bootFirstPrincipleLabFiles();
const version = await runtime.repository.getVersion(versionId);
if (!version?.storageKey) throw new Error('The requested file version is unavailable or not promoted.');
const hash = createHash('sha256');
let bytes = 0;
for await (const chunk of await runtime.store.openRead(version.storageKey)) {
  hash.update(chunk);
  bytes += chunk.length;
}
const actual = hash.digest('hex');
const ok = actual === version.sha256 && bytes === Number(version.bytes);
console.log(JSON.stringify({ versionId, expected: version.sha256, actual, bytes, ok }, null, 2));
process.exitCode = ok ? 0 : 1;
