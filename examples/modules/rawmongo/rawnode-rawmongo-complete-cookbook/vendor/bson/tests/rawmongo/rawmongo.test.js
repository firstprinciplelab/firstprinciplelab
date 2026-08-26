'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const BSON = require('../../index.cjs');
const { crc32c } = require('raw-bson/rawmongo');

test('RawMongo OP_MSG uses segmented leased BSON and verifies CRC-32C', async () => {
  const codec = BSON.createRawMongoCodec();
  const message = codec.encodeOpMsg(
    { insert: 'users', ordered: true, $db: 'app' },
    { identifier: 'documents', documents: [{ id: 1 }, { id: 2 }], checksumPresent: true },
  );
  assert.equal(message.segments.length >= 6, true);
  assert.equal(codec.runtime.arena.snapshot().leasedBytes > 0, true);

  const contiguous = message.toBuffer();
  const decoded = codec.decodeOpMsg(contiguous);
  assert.equal(decoded.sections[0].document.insert, 'users');
  assert.deepEqual(decoded.sections[1].documents, [{ id: 1 }, { id: 2 }]);
  assert.equal(typeof decoded.checksum, 'number');

  const corrupt = Buffer.from(contiguous);
  corrupt[25] ^= 1;
  assert.throws(() => codec.decodeOpMsg(corrupt), /checksum/i);

  message.release();
  assert.equal(codec.runtime.arena.snapshot().leasedBytes, 0);
  await codec.close();
});

test('WireMessage releases leases only after the final socket write callback', async () => {
  const codec = BSON.createRawMongoCodec();
  const message = codec.encodeOpMsg({ ping: 1, $db: 'admin' });
  let bytes = 0;
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      bytes += chunk.byteLength;
      setImmediate(callback);
    },
  });
  await message.writeToAsync(sink);
  assert.equal(bytes, message.byteLength);
  assert.equal(message.released, true);
  assert.equal(codec.runtime.arena.snapshot().leasedBytes, 0);
  await codec.close();
});

test('write batches respect negotiated document, message and batch limits', async () => {
  const codec = BSON.createRawMongoCodec({
    maxBsonObjectSize: 128,
    maxMessageSizeBytes: 180,
    maxWriteBatchSize: 2,
  });
  const documents = Array.from({ length: 5 }, (_, index) => ({ index, value: 'x'.repeat(10) }));
  const batches = codec.planWriteBatches({ insert: 'x', $db: 'db' }, documents, { identifier: 'documents' });
  assert.equal(batches.flat().length, 5);
  assert.equal(batches.every((batch) => batch.length <= 2), true);
  const messages = codec.encodeOpMsgBatches({ insert: 'x', $db: 'db' }, documents, { identifier: 'documents' });
  assert.equal(messages.every((message) => message.byteLength <= 180), true);
  for (const message of messages) message.release();
  await codec.close();
});


test('CRC-32C matches the canonical Castagnoli check vector', () => {
  assert.equal(crc32c(Buffer.from('123456789')), 0xe3069283);
});

test('bulk OP_MSG leases use bounded document-sized arena capacity', async () => {
  const runtime = BSON.createBSON({ profile: 'rawmongo' });
  const codec = new BSON.RawMongoBsonCodec(runtime);
  const documents = Array.from({ length: 100 }, (_, index) => ({
    index,
    value: `document-${index}-${'x'.repeat(120)}`,
  }));

  const message = codec.encodeOpMsg(
    { insert: 'bench', ordered: false, $db: 'bench' },
    { identifier: 'documents', documents },
  );

  const active = runtime.arena.snapshot();
  assert.equal(active.leasedBytes < 8 * 1024 * 1024, true);
  assert.equal(active.highWaterBytes < 8 * 1024 * 1024, true);
  assert.equal(message.segments.length, 103);

  message.release();
  const released = runtime.arena.snapshot();
  assert.equal(released.leasedBytes, 0);
  assert.equal(released.retainedBytes <= 4 * 64 * 1024, true);
  await codec.close();
});
