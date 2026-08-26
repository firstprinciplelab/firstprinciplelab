'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ejson = require('../../src/enterprise/ejson');
const onDemand = require('../../src/enterprise/on-demand');
const BSON = require('../../index.cjs');

test('EJSON subpath exposes namespace and top-level functions', async () => {
  assert.equal(typeof ejson.EJSON.parse, 'function');
  assert.equal(ejson.parse, ejson.EJSON.parse);
  assert.equal(ejson.stringify, ejson.EJSON.stringify);
  const text = ejson.stringify({ value: new BSON.Int32(7) }, { relaxed: false });
  assert.equal(ejson.parse(text).value.valueOf(), 7);

  const esm = await import('../../src/enterprise/ejson/index.mjs');
  assert.equal(typeof esm.parse, 'function');
  assert.equal(esm.default, esm.EJSON);
});

test('on-demand subpath exposes parser and namespace', async () => {
  const bytes = BSON.serialize({ value: 1 });
  assert.equal(onDemand.parseToElements, onDemand.onDemand.parseToElements);
  assert.equal(onDemand.parseToElements(bytes).length, 1);

  const esm = await import('../../src/enterprise/on-demand/index.mjs');
  assert.equal(typeof esm.parseToElements, 'function');
  assert.equal(esm.default, esm.onDemand);
});

test('stream subpath runtime matches its declared convenience API', async () => {
  const stream = require('../../src/enterprise/stream');
  assert.equal(typeof stream.createDocumentFramer, 'function');
  assert.equal(typeof stream.createDecodeStream, 'function');
  assert.equal(typeof stream.createEncodeStream, 'function');
  assert.equal(typeof stream.decodeBsonSequence, 'function');
  assert.equal(typeof stream.encodeBsonSequence, 'function');

  const decode = stream.createDecodeStream();
  const encode = stream.createEncodeStream();
  assert.equal(decode.constructor.name, 'BsonDecodeStream');
  assert.equal(encode.constructor.name, 'BsonEncodeStream');
  decode.destroy();
  encode.destroy();

  const esm = await import('../../src/enterprise/stream/index.mjs');
  assert.equal(typeof esm.createDecodeStream, 'function');
  assert.equal(typeof esm.createEncodeStream, 'function');
});
