'use strict';

const { Buffer } = require('node:buffer');

class BsonChunkQueue {
  constructor() { this.chunks = []; this.byteLength = 0; }

  push(chunk) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    if (buffer.byteLength === 0) return;
    this.chunks.push(buffer);
    this.byteLength += buffer.byteLength;
  }

  peekInt32LE() {
    if (this.byteLength < 4) return null;
    const first = this.chunks[0];
    if (first.byteLength >= 4) return first.readInt32LE(0);
    const scratch = Buffer.allocUnsafe(4);
    this.copyInto(scratch, 0, 4, false);
    return scratch.readInt32LE(0);
  }

  copyInto(target, targetOffset, length, consume = true) {
    if (length > this.byteLength) throw new RangeError('Chunk queue does not contain enough bytes');
    let remaining = length;
    let written = targetOffset;
    let index = 0;
    let localOffset = 0;
    while (remaining > 0) {
      const chunk = this.chunks[index];
      const available = chunk.byteLength - localOffset;
      const take = Math.min(available, remaining);
      chunk.copy(target, written, localOffset, localOffset + take);
      written += take;
      remaining -= take;
      if (take === available) { index++; localOffset = 0; }
      else localOffset += take;
    }
    if (consume) this.consume(length);
    return target;
  }

  read(length) {
    if (length > this.byteLength) return null;
    const first = this.chunks[0];
    if (first.byteLength === length) {
      this.chunks.shift();
      this.byteLength -= length;
      return first;
    }
    if (first.byteLength > length) {
      const output = first.subarray(0, length);
      this.chunks[0] = first.subarray(length);
      this.byteLength -= length;
      return output;
    }
    const output = Buffer.allocUnsafe(length);
    return this.copyInto(output, 0, length, true);
  }

  consume(length) {
    if (length > this.byteLength) throw new RangeError('Chunk queue does not contain enough bytes');
    let remaining = length;
    while (remaining > 0) {
      const first = this.chunks[0];
      if (remaining < first.byteLength) {
        this.chunks[0] = first.subarray(remaining);
        this.byteLength -= remaining;
        return;
      }
      remaining -= first.byteLength;
      this.byteLength -= first.byteLength;
      this.chunks.shift();
    }
  }

  clear() { this.chunks.length = 0; this.byteLength = 0; }
}

module.exports = { BsonChunkQueue };
