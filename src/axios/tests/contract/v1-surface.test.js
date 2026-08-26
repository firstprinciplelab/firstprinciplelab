'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Transform } from 'node:stream';

const require = createRequire(import.meta.url);
const pkg = require('../../index.cjs');
const manifest = JSON.parse(await readFile(new URL('../../contracts/v1-public-manifest.json', import.meta.url), 'utf8'));

function methods(value) {
  const output = new Set();
  for (let prototype = Object.getPrototypeOf(value); prototype && prototype !== Object.prototype; prototype = Object.getPrototypeOf(prototype)) {
    for (const name of Object.getOwnPropertyNames(prototype)) if (typeof value[name] === 'function') output.add(name);
  }
  return output;
}

test('CommonJS root preserves V1 exports and independent eager instances', () => {
  assert.equal(typeof pkg, 'function');
  assert.equal(pkg, pkg.Axios);
  assert.equal(pkg, pkg.LegacyAxios);
  assert.ok(pkg.axios instanceof pkg);
  assert.ok(pkg.app instanceof pkg);
  assert.notEqual(pkg.axios, pkg.app);
});

test('legacy instance remains a Transform and exposes every captured method', async () => {
  const axios = new pkg();
  try {
    assert.ok(axios instanceof Transform);
    const actual = methods(axios);
    for (const name of manifest.prototypeMethods) assert.ok(actual.has(name), `missing V1 method ${name}`);
  } finally { await axios.close(); }
});

test('legacy event and channel histories still replay', async () => {
  const axios = new pkg();
  try {
    axios.message({ id: 1 }, 'saved');
    const events = [];
    axios.on('saved', (value) => events.push(value.id));
    assert.deepEqual(events, [1]);

    axios.publish('orders', { id: 2 });
    const channels = [];
    axios.subscribe('orders', (name, value) => channels.push([name, value.id]));
    assert.deepEqual(channels, [['orders', 2]]);
  } finally { await axios.close(); }
});

test('repaired compatibility helpers are functional', async () => {
  const axios = new pkg();
  try {
    axios.enableCompression();
    const compressed = await axios.compressData('hello');
    assert.equal((await axios.decompressData(compressed)).toString(), 'hello');
    const encrypted = axios.encryptData('secret', 'key');
    assert.equal(axios.decryptData(encrypted, 'key'), 'secret');
    const values = [];
    for await (const value of axios.getFromIterable([1, 2, 3])) values.push(value);
    assert.deepEqual(values, [1, 2, 3]);
  } finally { await axios.close(); }
});
