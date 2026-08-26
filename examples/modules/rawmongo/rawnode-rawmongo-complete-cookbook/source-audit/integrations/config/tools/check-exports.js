#!/usr/bin/env node
'use strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const failures = [];
const requiredRoot = [
  'default', 'config', 'createConfig', 'Config', 'ConfigService', 'ConfigKernel',
  'SchemaManager', 'SchemaRegistry', 'PatchKeyRing', 'SecretRegistry',
  'auditEnvText', 'sanitizeEnvText', 'HttpService', 'PubSubService',
];

const rootModule = await import(pathToFileURL(path.join(root, 'index.js')).href);
for (const symbol of requiredRoot) if (!(symbol in rootModule)) failures.push(`root export missing: ${symbol}`);
if (typeof rootModule.default !== 'function') failures.push('root default export must remain callable');

let checked = 0;
for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  if (subpath === './package.json') continue;
  const target = typeof definition === 'string' ? definition : definition?.import;
  if (!target) continue;
  try {
    await access(path.resolve(root, target));
    await import(pathToFileURL(path.resolve(root, target)).href);
    checked++;
  } catch (error) { failures.push(`${subpath} -> ${target}: ${error.message}`); }
  const types = typeof definition === 'object' ? definition.types : null;
  if (types) try { await access(path.resolve(root, types)); } catch { failures.push(`${subpath} types missing: ${types}`); }
}

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${checked} package exports and ${requiredRoot.length} root symbols: OK\n`);
