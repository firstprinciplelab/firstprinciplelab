'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');
const { createMalformedCorpus } = require('../../src/enterprise/testing/malformed.js');

test('strict profile rejects accessors without invoking them', async () => {
  const runtime = BSON.createBSON({ profile: 'strict' });
  let invocations = 0;
  const value = Object.defineProperty({}, 'secret', {
    enumerable: true,
    get() { invocations++; throw new Error('must not execute'); },
  });
  assert.throws(() => runtime.serialize(value), BSON.BSONAccessorError);
  assert.equal(invocations, 0);
  await runtime.close();
});

test('toBSON policies reject or allowlist custom serializers', async () => {
  class SafeValue { toBSON() { return { safe: true }; } }
  const strict = BSON.createBSON({ profile: 'strict' });
  assert.throws(() => strict.serialize({ value: new SafeValue() }), /toBSON/i);
  await strict.close();

  const production = BSON.createBSON({ profile: 'production', toBSONAllowlist: [SafeValue] });
  assert.deepEqual(production.deserialize(production.serialize({ value: new SafeValue() })), { value: { safe: true } });
  assert.throws(() => production.serialize({ value: { toBSON() { return { unsafe: true }; } } }), /allowlisted/i);
  await production.close();
});

test('duplicate-key policy preserves compatibility and rejects in strict mode', async () => {
  const bytes = Buffer.from([19, 0, 0, 0, 16, 97, 0, 1, 0, 0, 0, 16, 97, 0, 2, 0, 0, 0, 0]);
  assert.deepEqual(BSON.deserialize(bytes), { a: 2 });
  const strict = BSON.createBSON({ profile: 'strict' });
  assert.throws(() => strict.deserialize(bytes), BSON.BSONDuplicateKeyError);
  await strict.close();
});

test('depth, string, binary, key and work budgets fail with structured errors', async () => {
  const runtime = BSON.createBSON({
    profile: 'strict',
    limits: {
      enabled: true,
      maxDocumentBytes: 1_024,
      maxMessageBytes: 2_048,
      maxDepth: 2,
      maxKeys: 3,
      maxArrayItems: 3,
      maxStringBytes: 4,
      maxBinaryBytes: 4,
      maxWorkUnits: 4,
    },
  });
  assert.throws(() => runtime.serialize({ a: { b: { c: { d: 1 } } } }), BSON.BSONDepthError);
  assert.throws(() => runtime.serialize({ text: '12345' }), { code: 'BSON_MAX_STRING_BYTES_EXCEEDED' });
  assert.throws(() => runtime.serialize({ data: Buffer.alloc(5) }), { code: 'BSON_MAX_BINARY_BYTES_EXCEEDED' });
  assert.throws(() => runtime.serialize({ a: 1, b: 2, c: 3, d: 4 }), BSON.BSONLimitError);
  await runtime.close();
});

test('malformed corpus is rejected without out-of-bounds reads', () => {
  for (const fixture of createMalformedCorpus()) {
    assert.throws(() => BSON.deserialize(fixture.bytes), undefined, fixture.name);
  }
});
