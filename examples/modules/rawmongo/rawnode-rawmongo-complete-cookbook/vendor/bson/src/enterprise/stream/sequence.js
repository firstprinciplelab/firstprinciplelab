'use strict';

const { BsonChunkQueue } = require('./BsonChunkQueue');
const { BSONMalformedDocumentError } = require('../errors');

async function* decodeBsonSequence(runtime, source, options = {}) {
  const queue = new BsonChunkQueue();
  const maxDocumentBytes = options.maxDocumentBytes || runtime.profile.limits.maxDocumentBytes || 64 * 1024 * 1024;
  for await (const chunk of source) {
    if (options.signal?.aborted) throw options.signal.reason || new Error('BSON sequence decoding aborted');
    queue.push(chunk);
    while (queue.byteLength >= 4) {
      const size = queue.peekInt32LE();
      if (size < 5 || size > maxDocumentBytes) throw new BSONMalformedDocumentError(`Invalid BSON sequence document size ${size}`, 0);
      if (queue.byteLength < size) break;
      yield runtime.deserialize(queue.read(size), options.decode || options);
    }
  }
  if (queue.byteLength) throw new BSONMalformedDocumentError(`BSON sequence ended with ${queue.byteLength} trailing bytes`, 0);
}

async function* encodeBsonSequence(runtime, source, options = {}) {
  for await (const document of source) {
    if (options.signal?.aborted) throw options.signal.reason || new Error('BSON sequence encoding aborted');
    yield runtime.serialize(document, options.encode || options);
  }
}

module.exports = { decodeBsonSequence, encodeBsonSequence };
