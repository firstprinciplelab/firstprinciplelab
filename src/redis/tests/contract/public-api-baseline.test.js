'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('PUBLIC_API.json freezes exports and public prototype methods for every JavaScript subpath', async () => {
  const manifest = JSON.parse(await readFile(path.join(ROOT, 'PUBLIC_API.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(manifest.package, pkg.name);

  for (const [subpath, expected] of Object.entries(manifest.subpaths)) {
    const definition = pkg.exports[subpath];
    const target = typeof definition === 'string' ? definition : definition?.import || definition?.default;
    assert.equal(target, expected.target, `${subpath} runtime target changed`);
    const module = await import(`${pathToFileURL(path.resolve(ROOT, target)).href}?public-api-test=${encodeURIComponent(subpath)}`);
    assert.deepEqual(Object.keys(module).sort(), expected.exports, `${subpath} exports changed`);

    const prototypes = {};
    for (const name of Object.keys(module).sort()) {
      const value = module[name];
      if (typeof value !== 'function' || !value.prototype) continue;
      const methods = Object.getOwnPropertyNames(value.prototype)
        .filter((method) => method !== 'constructor')
        .sort();
      if (methods.length) prototypes[name] = methods;
    }
    assert.deepEqual(prototypes, expected.prototypes, `${subpath} public prototype surface changed`);
  }
});
