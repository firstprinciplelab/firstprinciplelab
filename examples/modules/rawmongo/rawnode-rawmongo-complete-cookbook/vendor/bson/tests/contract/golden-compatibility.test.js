'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');
const golden = require('../fixtures/golden');

const oid = '64b64c7f9f1b2c3d4e5f6789';
const cases = {
  basic: { a: 1, b: 'x', c: true, d: null },
  nested: { arr: [1, undefined, 'x', { z: 2 }], obj: { empty: {} } },
  types: { id: new bson.ObjectId(oid), i: new bson.Int32(4), l: bson.Long.fromBits(1, 65536, false), d: new bson.Double(-0), dec: bson.Decimal128.fromString('1.25') },
  code: { code: new bson.Code('return x', { x: 1 }) },
  ref: { ref: new bson.DBRef('users', new bson.ObjectId(oid), 'app', { tenant: 't1' }) },
  regex: { rx: new bson.BSONRegExp('a.*', 'im'), native: /ab/gi },
  binary: { bin: new bson.Binary(Buffer.from([1, 2, 3]), 0), uuid: new bson.UUID('00112233-4455-6677-8899-aabbccddeeff') },
  bigint: { value: 1234567890123456789n },
};

for (const [name, document] of Object.entries(cases)) {
  test(`v1 golden bytes: ${name}`, () => {
    assert.equal(Buffer.from(bson.serialize(document)).toString('hex'), golden[name]);
  });
}
