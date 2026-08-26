'use strict';

const { Buffer } = require('node:buffer');
const { BSONMalformedDocumentError, BSONLimitError } = require('../errors');

class BsonFrameQueue {
  constructor(options = {}) {
    this.maxDocumentBytes = Number.isFinite(options.maxDocumentBytes) ? options.maxDocumentBytes : 64 * 1024 * 1024;
    this.maxBufferedBytes = Number.isFinite(options.maxBufferedBytes) ? options.maxBufferedBytes : this.maxDocumentBytes * 2;
    this.copySplitDocuments = options.copySplitDocuments !== false;
    this.chunks = [];
    this.totalBytes = 0;
    this.expectedBytes = null;
    this.copiedBytes = 0;
    this.frames = 0;
  }

  push(chunk) {
    if (!(chunk instanceof Uint8Array)) throw new TypeError('BSON stream chunks must be Buffer or Uint8Array values');
    if (chunk.byteLength === 0) return [];
    const local = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    this.chunks.push({ buffer: local, offset: 0 });
    this.totalBytes += local.byteLength;
    if (this.totalBytes > this.maxBufferedBytes) {
      throw new BSONLimitError(`Buffered BSON stream bytes ${this.totalBytes} exceed ${this.maxBufferedBytes}`, {
        code: 'BSON_MAX_BUFFERED_BYTES_EXCEEDED',
        expected: this.maxBufferedBytes,
        actual: this.totalBytes,
      });
    }
    return this.drain();
  }

  drain() {
    const output = [];
    while (true) {
      if (this.expectedBytes == null) {
        if (this.totalBytes < 4) break;
        this.expectedBytes = this._peekInt32LE();
        if (this.expectedBytes < 5) {
          throw new BSONMalformedDocumentError(`bson size must be >= 5, is ${this.expectedBytes}`, 0);
        }
        if (this.expectedBytes > this.maxDocumentBytes) {
          throw new BSONLimitError(`BSON stream document ${this.expectedBytes} exceeds ${this.maxDocumentBytes}`, {
            code: 'BSON_MAX_DOCUMENT_BYTES_EXCEEDED',
            expected: this.maxDocumentBytes,
            actual: this.expectedBytes,
          });
        }
      }
      if (this.totalBytes < this.expectedBytes) break;
      const frame = this._consume(this.expectedBytes);
      if (frame[frame.byteLength - 1] !== 0) {
        throw new BSONMalformedDocumentError('BSON documents must end in 0x00', frame.byteLength - 1);
      }
      output.push(frame);
      this.frames++;
      this.expectedBytes = null;
    }
    return output;
  }

  _peekInt32LE() {
    const first = this.chunks[0];
    if (first.buffer.byteLength - first.offset >= 4) return first.buffer.readInt32LE(first.offset);
    const scratch = Buffer.allocUnsafe(4);
    let written = 0;
    for (const chunk of this.chunks) {
      const available = Math.min(4 - written, chunk.buffer.byteLength - chunk.offset);
      chunk.buffer.copy(scratch, written, chunk.offset, chunk.offset + available);
      written += available;
      if (written === 4) break;
    }
    return scratch.readInt32LE(0);
  }

  _consume(bytes) {
    const first = this.chunks[0];
    const firstAvailable = first.buffer.byteLength - first.offset;
    if (firstAvailable >= bytes) {
      const output = first.buffer.subarray(first.offset, first.offset + bytes);
      first.offset += bytes;
      this.totalBytes -= bytes;
      if (first.offset === first.buffer.byteLength) this.chunks.shift();
      return output;
    }

    const output = Buffer.allocUnsafe(bytes);
    let written = 0;
    while (written < bytes) {
      const chunk = this.chunks[0];
      const available = Math.min(bytes - written, chunk.buffer.byteLength - chunk.offset);
      chunk.buffer.copy(output, written, chunk.offset, chunk.offset + available);
      chunk.offset += available;
      written += available;
      this.totalBytes -= available;
      if (chunk.offset === chunk.buffer.byteLength) this.chunks.shift();
    }
    this.copiedBytes += bytes;
    return output;
  }

  finish() {
    if (this.totalBytes !== 0) {
      throw new BSONMalformedDocumentError(`BSON stream ended with ${this.totalBytes} incomplete bytes`, 0);
    }
  }

  snapshot() {
    return Object.freeze({
      bufferedBytes: this.totalBytes,
      chunks: this.chunks.length,
      expectedBytes: this.expectedBytes,
      frames: this.frames,
      copiedBytes: this.copiedBytes,
    });
  }
}

module.exports = { BsonFrameQueue };
