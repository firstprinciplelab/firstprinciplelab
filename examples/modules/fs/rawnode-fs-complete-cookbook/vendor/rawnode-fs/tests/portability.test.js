'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function collect(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (['node_modules', '.git', '.rawnode'].includes(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute, output);
    else if (entry.isFile()) output.push(path.relative(root, absolute).split(path.sep).join('/'));
  }
  return output;
}

test('distribution has no case-fold path collisions', async () => {
  const seen = new Map();
  for (const file of await collect(root)) {
    const key = file.normalize('NFC').toLocaleLowerCase('en-US');
    assert.equal(seen.has(key), false, `${file} collides with ${seen.get(key)}`);
    seen.set(key, file);
  }
});

test('both HTTP driver package spellings resolve the same implementation', async () => {
  const preferred = await import('rawnode-fs/drivers/HttpReadOnlyDriver.js');
  const legacy = await import('rawnode-fs/drivers/HttpReadonlyDriver.js');
  assert.equal(preferred.default, legacy.default);
  assert.equal(preferred.HttpReadOnlyDriver, legacy.HttpReadOnlyDriver);
  assert.equal(preferred.HttpReadonlyDriver, legacy.HttpReadonlyDriver);
  assert.equal(preferred.HttpReadOnlyDriver, preferred.HttpReadonlyDriver);
});
