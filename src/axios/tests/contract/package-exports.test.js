'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('package is dependency-free and every declaration target exists', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies, {});
  assert.deepEqual(pkg.optionalDependencies, {});
  assert.deepEqual(pkg.peerDependencies, {});
  for (const definition of Object.values(pkg.exports)) {
    if (!definition || typeof definition !== 'object' || !definition.types) continue;
    await access(path.resolve(root, definition.types));
  }
});

test('ESM root exposes modern and compatibility surfaces', async () => {
  const module = await import('../../index.js');
  for (const name of ['Axios', 'LegacyAxios', 'Http', 'HttpClient', 'HttpResponse', 'RequestBuilder', 'AxiosManager', 'FakeTransport', 'AxiosServiceProvider']) assert.ok(name in module, name);
  assert.equal(module.default, module.Axios);
});
