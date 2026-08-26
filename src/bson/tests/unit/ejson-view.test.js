'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');

test('canonical EJSON preserves BSON wrapper types', () => {
  const value = {
    id: new BSON.ObjectId('64b9523b35795e90949872a1'),
    long: BSON.Long.fromString('9007199254740993'),
    decimal: BSON.Decimal128.fromString('42.25'),
    binary: new BSON.Binary(Buffer.from([1, 2, 3])),
  };
  const text = BSON.EJSON.stringify(value, { relaxed: false });
  const output = BSON.EJSON.parse(text, { relaxed: false });
  assert.equal(output.id.toHexString(), value.id.toHexString());
  assert.equal(output.long.toString(), value.long.toString());
  assert.equal(output.decimal.toString(), value.decimal.toString());
});

test('document views decode selected fields lazily and enforce ownership', () => {
  const bytes = BSON.serialize({ _id: new BSON.ObjectId('64b9523b35795e90949872a1'), name: 'RawNode', count: 42, nested: { ok: true } });
  const view = BSON.view(bytes);
  assert.equal(view.has('name'), true);
  assert.equal(view.getString('name'), 'RawNode');
  assert.equal(view.getInt32('count'), 42);
  assert.equal(view.getObjectId('_id').toHexString(), '64b9523b35795e90949872a1');
  assert.equal(view.element('nested').view().get('ok'), true);
  assert.deepEqual(view.select(['name', 'count']), { name: 'RawNode', count: 42 });
  assert.equal(view.release(), true);
  assert.throws(() => view.get('name'), /released/i);
});
