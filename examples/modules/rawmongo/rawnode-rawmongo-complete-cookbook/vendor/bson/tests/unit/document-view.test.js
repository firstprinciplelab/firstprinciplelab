'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('document views lazily inspect and selectively materialize fields', () => {
  const id = new bson.ObjectId('64b64c7f9f1b2c3d4e5f6789');
  const bytes = bson.serialize({ _id: id, name: 'RawNode', count: 42, nested: { active: true } });
  const view = bson.view(bytes);
  assert.equal(view.getString('name'), 'RawNode');
  assert.equal(view.getInt32('count'), 42);
  assert.equal(view.getObjectId('_id').toHexString(), id.toHexString());
  assert.equal(view.getView('nested').get('active'), true);
  assert.deepEqual(Array.from(view.keys()), ['_id', 'name', 'count', 'nested']);
  assert.equal(view.size, 4);
  assert.deepEqual(view.select(['name', 'count']), { name: 'RawNode', count: 42 });
  assert.deepEqual(view.toObject(), { _id: id, name: 'RawNode', count: 42, nested: { active: true } });
  assert.equal(view.release(), true);
  assert.throws(() => view.has('name'), { code: 'BSON_VIEW_RELEASED' });
});

test('array views expose fluent random access without eager parent materialization', () => {
  const bytes = bson.serialize({ values: [1, 'two', { ok: true }, [3, 4]] });
  const document = bson.view(bytes);
  const array = document.getView('values');
  assert.ok(array instanceof bson.BsonArrayView);
  assert.equal(array.length, 4);
  assert.equal(array.at(0), 1);
  assert.equal(array.at(-3), 'two');
  assert.equal(array.at(2).get('ok'), true);
  assert.deepEqual(array.at(3).toArray(), [3, 4]);
  assert.deepEqual(array.toArray().slice(0, 2), [1, 'two']);
  array.release();
  document.release();
});
