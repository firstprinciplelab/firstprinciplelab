'use strict';

const { Transform } = require('node:stream');
const { BsonChunkQueue } = require('./BsonChunkQueue');
const { BSONLimitError, BSONMalformedDocumentError } = require('../errors');

class BsonDocumentFramer extends Transform {
  constructor(options = {}) {
    super({ readableObjectMode: true, writableObjectMode: false, ...options.streamOptions });
    this.queue = new BsonChunkQueue();
    this.maxDocumentBytes = Number.isSafeInteger(options.maxDocumentBytes)
      ? options.maxDocumentBytes
      : 64 * 1024 * 1024;
    this.maxBufferedBytes = Number.isSafeInteger(options.maxBufferedBytes)
      ? options.maxBufferedBytes
      : this.maxDocumentBytes * 2;
  }

  get bufferedBytes() { return this.queue.byteLength; }

  feed(chunk) {
    this.queue.push(chunk);
    if (this.queue.byteLength > this.maxBufferedBytes) {
      throw new BSONLimitError('Buffered BSON stream bytes exceed configured maximum', {
        code: 'BSON_MAX_BUFFERED_BYTES_EXCEEDED', expected: this.maxBufferedBytes,
        actual: this.queue.byteLength,
      });
    }

    const documents = [];
    while (this.queue.byteLength >= 4) {
      const size = this.queue.peekInt32LE();
      if (size < 5) throw new BSONMalformedDocumentError(`bson size must be >= 5, is ${size}`, 0);
      if (size > this.maxDocumentBytes) {
        throw new BSONLimitError(`BSON document size ${size} exceeds ${this.maxDocumentBytes}`, {
          code: 'BSON_MAX_DOCUMENT_BYTES_EXCEEDED', expected: this.maxDocumentBytes, actual: size,
        });
      }
      if (this.queue.byteLength < size) break;
      const document = this.queue.read(size);
      if (document[size - 1] !== 0) {
        throw new BSONMalformedDocumentError('BSON stream document is missing terminator', size - 1);
      }
      documents.push(document);
    }
    return documents;
  }

  finish() {
    if (this.queue.byteLength !== 0) {
      throw new BSONMalformedDocumentError(
        `BSON stream ended with ${this.queue.byteLength} trailing bytes`,
        0,
      );
    }
    return true;
  }

  _transform(chunk, _encoding, callback) {
    try {
      for (const document of this.feed(chunk)) {
        if (!this.push(document)) break;
      }
      callback();
    } catch (error) { callback(error); }
  }

  _flush(callback) {
    try {
      this.finish();
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

module.exports = { BsonDocumentFramer };
