'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');
const { BsonFixtureFactory } = require('../../src/enterprise/testing/BsonFixtureFactory.js');

function deepDocument(depth) {
  const root = {};
  let current = root;
  for (let index = 0; index < depth; index++) {
    current.child = { index };
    current = current.child;
  }
  return root;
}

test('roundtrips the full BSON value family', () => {
  const id = new BSON.ObjectId('64b9523b35795e90949872a1');
  const uuid = new BSON.UUID('00112233-4455-6677-8899-aabbccddeeff');
  const document = {
    string: 'RawNode λ',
    int: new BSON.Int32(42),
    double: new BSON.Double(-0),
    long: BSON.Long.fromString('9007199254740993'),
    timestamp: BSON.Timestamp.fromBits(9, 7),
    decimal: BSON.Decimal128.fromString('123456.789'),
    id,
    binary: new BSON.Binary(Buffer.from([1, 2, 3]), BSON.Binary.SUBTYPE_DEFAULT),
    uuid,
    date: new Date('2026-07-16T12:00:00.000Z'),
    regexp: /rawnode/gi,
    bsonRegExp: new BSON.BSONRegExp('^raw', 'im'),
    code: new BSON.Code('return value;', { value: 1 }),
    symbol: new BSON.BSONSymbol('symbol'),
    min: new BSON.MinKey(),
    max: new BSON.MaxKey(),
    null: null,
    array: [1, 'two', true, null],
    object: { ok: true },
  };

  const bytes = BSON.serialize(document);
  const output = BSON.deserialize(bytes, { promoteLongs: false, bsonRegExp: true });
  assert.equal(output.string, document.string);
  assert.equal(output.id.toHexString(), id.toHexString());
  assert.equal(output.uuid.toHexString(), uuid.toHexString());
  assert.equal(output.decimal.toString(), '123456.789');
  assert.equal(output.long.toString(), '9007199254740993');
  assert.equal(Object.is(output.double, -0), true);
  assert.deepEqual(output.array, document.array);
});


test('Long string parsing is exact across signed and unsigned 64-bit boundaries', () => {
  const cases = [
    ['9007199254740993', false, '9007199254740993'],
    ['9223372036854775807', false, '9223372036854775807'],
    ['-9223372036854775808', false, '-9223372036854775808'],
    ['18446744073709551615', true, '18446744073709551615'],
  ];
  for (const [input, unsigned, expected] of cases) {
    const value = BSON.Long.fromStringStrict(input, unsigned);
    assert.equal(value.toString(), expected);
    const decoded = BSON.deserialize(BSON.serialize({ value }), { promoteLongs: false }).value;
    assert.equal(decoded.toBytesLE().join(','), value.toBytesLE().join(','));
    assert.equal(decoded.toString(), unsigned ? '-1' : expected);
  }
});

test('calculateObjectSize always matches the encoded byte length', () => {
  const factory = new BsonFixtureFactory(12345);
  for (let index = 0; index < 1_000; index++) {
    const document = factory.document({ maxDepth: 4, maxKeys: 6, maxArrayItems: 6 });
    for (const ignoreUndefined of [true, false]) {
      const options = { ignoreUndefined };
      assert.equal(BSON.calculateObjectSize(document, options), BSON.serialize(document, options).byteLength);
    }
  }
});

test('direct-target serialization honors nonzero offsets', () => {
  const target = Buffer.alloc(256, 0xaa);
  const result = BSON.serializeIntoBuffer({ name: 'direct', count: 7 }, target, { index: 19 });
  assert.equal(result.bytesWritten, result.nextIndex - 19);
  assert.equal(result.lastIndex, result.nextIndex - 1);
  assert.deepEqual(BSON.deserialize(target.subarray(19, result.nextIndex)), { name: 'direct', count: 7 });
  assert.equal(target[18], 0xaa);
});

test('legacy serializeWithBufferAndIndex retains its last-index return contract', () => {
  const target = Buffer.alloc(64);
  const last = BSON.serializeWithBufferAndIndex({ a: 1 }, target, { index: 8 });
  assert.equal(last, 19);
  assert.deepEqual(BSON.deserialize(target.subarray(8, last + 1)), { a: 1 });
});

test('iterative encoder and decoder handle very deep documents without call-stack failure', () => {
  const document = deepDocument(12_000);
  const bytes = BSON.serialize(document);
  const output = BSON.deserialize(bytes);
  let current = output;
  for (let index = 0; index < 12_000; index++) current = current.child;
  assert.equal(current.index, 11_999);
});

test('leased serialization is zero-copy and returns capacity to the arena', () => {
  const runtime = BSON.createBSON({ profile: 'production' });
  const lease = runtime.serializeLeased({ leased: true, payload: 'x'.repeat(1_000) });
  assert.equal(runtime.deserialize(lease.bytes).leased, true);
  assert.equal(runtime.arena.snapshot().leasedBytes > 0, true);
  assert.equal(lease.release(), true);
  assert.equal(lease.release(), false);
  assert.equal(runtime.arena.snapshot().leasedBytes, 0);
  return runtime.close();
});

test('leased fast encoding grows bounded arena capacity without corrupting BSON', async () => {
  const runtime = BSON.createBSON({ profile: 'rawmongo' });
  const document = { value: 'x'.repeat(256 * 1024), tail: 42 };
  const lease = runtime.serializeLeased(document);
  try {
    assert.equal(lease.byteLength > 256 * 1024, true);
    assert.deepEqual(runtime.deserialize(lease.bytes), document);
    assert.equal(runtime.arena.snapshot().grows >= 1, true);
  } finally {
    lease.release();
    await runtime.close();
  }
});
