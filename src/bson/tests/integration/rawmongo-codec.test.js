'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bson = require('../..');

test('RawMongo codec emits segmented OP_MSG without aggregating document sequences', async () => {
  const runtime = bson.createBSON({ profile: 'rawmongo' });
  const codec = new bson.RawMongoBsonCodec(runtime);
  codec.negotiate({ maxBsonObjectSize: 16 * 1024 * 1024, maxMessageSizeBytes: 48 * 1024 * 1024, maxWriteBatchSize: 1000 });
  const message = codec.encodeOpMsg({ insert: 'users', $db: 'app' }, {
    identifier: 'documents',
    documents: [{ name: 'A' }, { name: 'B' }],
  });
  assert.equal(message.segments.length, 5);
  assert.equal(message.byteLength, message.toBuffer().byteLength);
  const decoded = codec.decodeOpMsg(message.toBuffer());
  assert.equal(decoded.sections[0].document.insert, 'users');
  assert.deepEqual(decoded.sections[1].documents, [{ name: 'A' }, { name: 'B' }]);
  await runtime.close();
});
