'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('worker codec preserves native numbers and BSON wrapper types', async () => {
  const runtime = bson.createBSON({ profile: 'production', workers: { enabled: true, size: 1, maxQueued: 4, timeoutMs: 5_000 } });
  const input = { count: 1, id: new bson.ObjectId('64b64c7f9f1b2c3d4e5f6789'), long: bson.Long.fromString('9007199254740993') };
  const bytes = await runtime.serializeAsync(input);
  const output = await runtime.deserializeAsync(bytes, { promoteLongs: false });
  assert.equal(output.count, 1);
  assert.equal(output.id._bsontype, 'ObjectId');
  assert.equal(output.long._bsontype, 'Long');
  await runtime.close();
});
