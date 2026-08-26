'use strict';

const { Transform } = require('node:stream');
const { BsonChunkQueue } = require('./BsonChunkQueue');
const { BSONLimitError, BSONMalformedDocumentError } = require('../errors');

class BsonDecodeStream extends Transform {
  constructor(runtime, options = {}) {
    super({ readableObjectMode: true, writableObjectMode: false, ...options.streamOptions });
    this.runtime = runtime;
    this.decodeOptions = options.decode || options;
    this.queue = new BsonChunkQueue();
    this.maxDocumentBytes = options.maxDocumentBytes || runtime.profile.limits.maxDocumentBytes || 64 * 1024 * 1024;
  }

  _transform(chunk, _encoding, callback) {
    try {
      this.queue.push(chunk);
      while (this.queue.byteLength >= 4) {
        const size = this.queue.peekInt32LE();
        if (size < 5) throw new BSONMalformedDocumentError(`bson size must be >= 5, is ${size}`, 0);
        if (size > this.maxDocumentBytes) throw new BSONLimitError('BSON stream document exceeds maximum', {
          code: 'BSON_MAX_DOCUMENT_BYTES_EXCEEDED', expected: this.maxDocumentBytes, actual: size,
        });
        if (this.queue.byteLength < size) break;
        const bytes = this.queue.read(size);
        if (!this.push(this.runtime.deserialize(bytes, this.decodeOptions))) break;
      }
      callback();
    } catch (error) { callback(error); }
  }

  _flush(callback) {
    callback(this.queue.byteLength
      ? new BSONMalformedDocumentError(`BSON stream ended with ${this.queue.byteLength} trailing bytes`, 0)
      : null);
  }
}

module.exports = { BsonDecodeStream };
