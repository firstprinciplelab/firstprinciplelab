#!/usr/bin/env node
'use strict';

import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const failures = [];
let imported = 0;

for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  if (subpath === './package.json') {
    try { await access(path.resolve(root, definition)); }
    catch { failures.push(`${subpath}: missing ${definition}`); }
    continue;
  }
  const target = typeof definition === 'string' ? definition : definition?.import;
  const types = typeof definition === 'object' ? definition?.types : null;
  if (!target) { failures.push(`${subpath}: import target missing`); continue; }
  try {
    await access(path.resolve(root, target));
    await import(pathToFileURL(path.resolve(root, target)).href);
    imported++;
  } catch (error) {
    failures.push(`${subpath} -> ${target}: ${error?.message || error}`);
  }
  if (types) {
    try { await access(path.resolve(root, types)); }
    catch { failures.push(`${subpath}: declaration missing ${types}`); }
  }
}

const rootModule = await import(pathToFileURL(path.join(root, 'index.js')).href);
for (const name of [
  'createSessionMiddleware', 'SessionManager', 'MemoryStore', 'NativeStore',
  'RedisStore', 'MongoStore', 'EncryptedStore', 'SessionStoreManager',
  'SessionConfiguration', 'SessionCommitCoordinator', 'SessionCommitQueue',
  'SessionInvalidationBus', 'RedisStreamInvalidationTransport',
  'RedisSessionRegistry', 'MongoSessionRegistry', 'SessionRevocationService',
  'SessionHealth', 'SessionDiagnostics', 'SessionFlightRecorder',
  'SessionServiceProvider', 'FakeSession', 'SessionRequestHarness',
]) if (!(name in rootModule)) failures.push(`root export missing: ${name}`);

const directProvider = await import(pathToFileURL(path.join(root, 'src/foundation/providers/SessionServiceProvider.js')).href);
const canonicalProvider = await import(pathToFileURL(path.join(root, 'src/session/integrations/SessionServiceProvider.js')).href);
if (directProvider.SessionServiceProvider !== canonicalProvider.SessionServiceProvider) {
  failures.push('Foundation provider does not re-export the canonical SessionServiceProvider identity.');
}

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else {
  process.stdout.write(`Validated ${imported} importable package entrypoints, declarations, and canonical provider identity: OK\n`);
}
