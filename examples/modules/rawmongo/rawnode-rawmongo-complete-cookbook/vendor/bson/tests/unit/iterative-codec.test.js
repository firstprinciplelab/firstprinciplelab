'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('iterative serializer, deserializer and size calculator handle deep documents', () => {
  let document = { value: 1 };
  for (let index = 0; index < 5_000; index++) document = { next: document };
  const size = bson.calculateObjectSize(document);
  const bytes = bson.serialize(document);
  assert.equal(bytes.byteLength, size);
  let output = bson.deserialize(bytes);
  for (let index = 0; index < 5_000; index++) output = output.next;
  assert.equal(output.value, 1);
});

test('Map size calculation and serialization agree', () => {
  const document = new Map([['a', 1], ['b', 'value'], ['nested', new Map([['x', true]])]]);
  assert.equal(bson.calculateObjectSize(document), bson.serialize(document).byteLength);
  assert.deepEqual(bson.deserialize(bson.serialize(document)), { a: 1, b: 'value', nested: { x: true } });
});

test('reentrant toBSON serialization cannot overwrite an outer operation', () => {
  let nestedBytes;
  const document = {
    before: 'safe',
    custom: {
      toBSON() {
        nestedBytes = bson.serialize({ nested: true, value: 42 });
        return { afterNested: 'still-safe' };
      },
    },
    after: 'safe',
  };
  const output = bson.deserialize(bson.serialize(document));
  assert.deepEqual(output, { before: 'safe', custom: { afterNested: 'still-safe' }, after: 'safe' });
  assert.deepEqual(bson.deserialize(nestedBytes), { nested: true, value: 42 });
});
