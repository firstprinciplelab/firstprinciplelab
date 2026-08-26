'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');

async function collect(iterable) {
  const output = [];
  for await (const value of iterable) output.push(value);
  return output;
}

test('decode stream handles every byte boundary', async () => {
  const documents = [{ a: 1 }, { b: 'two' }, { nested: { ok: true } }];
  const encoded = documents.map((document) => BSON.serialize(document));
  const all = Buffer.concat(encoded);
  const output = [];
  const stream = BSON.createDecodeStream();
  stream.on('data', (value) => output.push(value));
  for (let index = 0; index < all.byteLength; index++) stream.write(all.subarray(index, index + 1));
  stream.end();
  await new Promise((resolve, reject) => stream.once('end', resolve).once('error', reject));
  assert.deepEqual(output, documents);
});

test('encode and decode sequence helpers are async-iterable and bounded', async () => {
  const documents = [{ a: 1 }, { b: 2 }];
  const chunks = await collect(BSON.encodeBsonSequence(documents));
  assert.equal(chunks.length, 2);
  assert.deepEqual(await collect(BSON.decodeBsonSequence(chunks)), documents);
});

test('framer rejects trailing partial documents', () => {
  const framer = BSON.createDocumentFramer();
  framer.feed(Buffer.from([12, 0, 0]));
  assert.throws(() => framer.finish(), /trailing|partial|incomplete/i);
});
