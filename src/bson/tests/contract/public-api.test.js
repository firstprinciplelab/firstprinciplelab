'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const BSON = require('../../index.cjs');

const LEGACY_EXPORTS = [
  'BSONValue', 'BSONError', 'BSONVersionError', 'BSONRuntimeError', 'BSONOffsetError',
  'Code', 'BSONSymbol', 'DBRef', 'Binary', 'ObjectId', 'UUID', 'Long', 'Timestamp',
  'Double', 'Int32', 'MinKey', 'MaxKey', 'BSONRegExp', 'Decimal128',
  'serialize', 'serializeWithBufferAndIndex', 'deserialize', 'calculateObjectSize',
  'setInternalBufferSize', 'deserializeStream', 'serializeInto', 'ByteUtils',
  'NumberUtils', 'BSONType', 'EJSON', 'onDemand',
];

const GOLDEN = [
  [{}, 'BQAAAAA='],
  [{ value: 1, text: 'compat', truthy: true, none: null }, 'MAAAABB2YWx1ZQABAAAAAnRleHQABwAAAGNvbXBhdAAIdHJ1dGh5AAEKbm9uZQAA'],
  [{ nested: { array: [1, 'two', false] } }, 'NAAAAANuZXN0ZWQAJwAAAARhcnJheQAbAAAAEDAAAQAAAAIxAAQAAAB0d28ACDIAAAAAAA=='],
  [{ undefinedValue: undefined, array: [undefined] }, 'FAAAAARhcnJheQAIAAAACjAAAAA='],
];

test('preserves every v1 public export', () => {
  assert.deepEqual(LEGACY_EXPORTS.filter((name) => !(name in BSON)), []);
});

test('preserves byte-for-byte v1 golden fixtures', () => {
  for (const [document, base64] of GOLDEN) {
    assert.equal(Buffer.from(BSON.serialize(document)).toString('base64'), base64);
  }
});

test('legacy subpath exposes an independent frozen v1 implementation', () => {
  const legacy = require('raw-bson/legacy');
  assert.deepEqual(Object.keys(legacy).sort(), LEGACY_EXPORTS.slice().sort());
  assert.equal(Object.isFrozen(legacy), true);
  assert.notEqual(legacy.serialize, BSON.serialize);
  assert.notEqual(legacy.Long, BSON.Long);
});

test('CommonJS and ESM entry points expose the same constructors and functions', async () => {
  const url = pathToFileURL(path.resolve(__dirname, '../../index.mjs')).href;
  const esm = await import(url);
  assert.equal(esm.ObjectId, BSON.ObjectId);
  assert.equal(esm.serialize, BSON.serialize);
  assert.equal(esm.default.createBSON, BSON.createBSON);
});

test('reentrant toBSON serialization cannot corrupt the outer operation', () => {
  const value = {
    before: 1,
    nested: {
      toBSON() {
        const inner = BSON.serialize({ safe: true, count: 2 });
        assert.deepEqual(BSON.deserialize(inner), { safe: true, count: 2 });
        return { afterInner: true };
      },
    },
    after: 3,
  };
  assert.deepEqual(BSON.deserialize(BSON.serialize(value)), {
    before: 1,
    nested: { afterInner: true },
    after: 3,
  });
});
