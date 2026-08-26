#!/usr/bin/env node
'use strict';

import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const failures = [];
for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  if (subpath === './package.json') { try { await access(path.resolve(root, definition)); } catch { failures.push(`${subpath}: missing ${definition}`); } continue; }
  if (definition.import) {
    try { await import(pathToFileURL(path.resolve(root, definition.import)).href); } catch (error) { failures.push(`${subpath} import: ${error.stack || error}`); }
  }
  if (definition.require) {
    try { createRequire(import.meta.url)(path.resolve(root, definition.require)); } catch (error) { failures.push(`${subpath} require: ${error.stack || error}`); }
  }
  if (definition.types) { try { await access(path.resolve(root, definition.types)); } catch { failures.push(`${subpath} types: missing ${definition.types}`); } }
}
const esm = await import(pathToFileURL(path.join(root, 'index.js')).href);
for (const name of ['Axios', 'LegacyAxios', 'axios', 'app', 'Http', 'HttpClient', 'HttpResponse', 'AxiosManager', 'AxiosServiceProvider', 'FakeTransport']) if (!(name in esm)) failures.push(`root export missing: ${name}`);
const cjs = createRequire(import.meta.url)(path.join(root, 'index.cjs'));
for (const name of ['Axios', 'LegacyAxios', 'axios', 'app', 'createAxios']) if (!(name in cjs)) failures.push(`CommonJS export missing: ${name}`);
if (failures.length) { failures.forEach((failure) => process.stderr.write(`${failure}\n`)); process.exitCode = 1; }
else process.stdout.write(`Checked ${Object.keys(pkg.exports).length} package exports and compatibility roots: OK\n`);
