'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { once } = require('node:events');
const bson = require('../..');

async function decodeSplit(input, split) {
  const decoder = bson.createDecodeStream();
  const values = [];
  decoder.on('data', (value) => values.push(value));
  Readable.from([input.subarray(0, split), input.subarray(split)]).pipe(decoder);
  await once(decoder, 'end');
  return values;
}

test('decode stream handles every split point across concatenated documents', async () => {
  const input = Buffer.concat([bson.serialize({ a: 1 }), bson.serialize({ b: 'two' }), bson.serialize({ c: [1, 2, 3] })]);
  for (let split = 0; split <= input.byteLength; split++) {
    assert.deepEqual(await decodeSplit(input, split), [{ a: 1 }, { b: 'two' }, { c: [1, 2, 3] }]);
  }
});

test('async sequence decoder handles chunked input', async () => {
  const input = Buffer.concat([bson.serialize({ a: 1 }), bson.serialize({ b: 2 })]);
  async function* chunks() { yield input.subarray(0, 3); yield input.subarray(3, 13); yield input.subarray(13); }
  const output = [];
  for await (const document of bson.decodeBsonSequence(bson.defaultRuntime, chunks())) output.push(document);
  assert.deepEqual(output, [{ a: 1 }, { b: 2 }]);
});
