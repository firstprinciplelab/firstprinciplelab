'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('production depth limits reject excessive work before stack exhaustion', async () => {
  const runtime = bson.createBSON({ profile: 'production', limits: { maxDepth: 8 } });
  let document = { value: 1 };
  for (let index = 0; index < 10; index++) document = { next: document };
  assert.throws(() => runtime.serialize(document), { code: 'BSON_MAX_DEPTH_EXCEEDED' });
  await runtime.close();
});

test('strict accessor policy rejects getters without invoking them', async () => {
  const runtime = bson.createBSON({ profile: 'strict' });
  let invoked = 0;
  const document = {};
  Object.defineProperty(document, 'secret', { enumerable: true, get() { invoked++; return 'value'; } });
  assert.throws(() => runtime.serialize(document), { code: 'BSON_ACCESSOR_REJECTED' });
  assert.equal(invoked, 0);
  await runtime.close();
});

test('strict duplicate-key decoding rejects malicious duplicate fields', async () => {
  const bytes = Buffer.from('13000000106100010000001061000200000000', 'hex');
  const compat = bson.createBSON({ profile: 'compat' });
  const strict = bson.createBSON({ profile: 'strict' });
  assert.deepEqual(compat.deserialize(bytes), { a: 2 });
  assert.throws(() => strict.deserialize(bytes), { code: 'BSON_DUPLICATE_KEY' });
  await compat.close(); await strict.close();
});

test('strict canonical arrays reject noncanonical index keys', async () => {
  const bytes = Buffer.from(bson.serialize({ values: [1, 2] }));
  const marker = Buffer.from([0x10, 0x30, 0x00, 0x01, 0x00, 0x00, 0x00]);
  const offset = bytes.indexOf(marker);
  assert.ok(offset > 0);
  bytes[offset + 1] = 0x31;
  const strict = bson.createBSON({ profile: 'strict' });
  assert.throws(() => strict.deserialize(bytes), /Non-canonical BSON array index/);
  await strict.close();
});
