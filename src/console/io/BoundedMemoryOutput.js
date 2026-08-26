'use strict';

import { Writable } from 'node:stream';

/** Backpressure-compatible bounded sink for embedded command execution. */
export class BoundedMemoryOutput extends Writable {
  constructor(options = {}) {
    super({ decodeStrings: true });
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 4 * 1024 * 1024);
    this.chunks = [];
    this.bytes = 0;
    this.truncated = false;
    this.isTTY = false;
    this.columns = options.columns || 120;
    this.rows = options.rows || 40;
  }

  _write(chunk, encoding, callback) {
    try {
      const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
      const remaining = this.maxBytes - this.bytes;
      if (remaining <= 0) this.truncated = true;
      else {
        const accepted = input.length <= remaining ? input : input.subarray(0, remaining);
        if (accepted.length) {
          this.chunks.push(Buffer.from(accepted));
          this.bytes += accepted.length;
        }
        if (accepted.length !== input.length) this.truncated = true;
      }
      callback();
    } catch (error) { callback(error); }
  }

  text() {
    const value = Buffer.concat(this.chunks, this.bytes).toString('utf8');
    return this.truncated ? `${value}\n[output truncated at ${this.maxBytes} bytes]\n` : value;
  }

  snapshot() {
    return Object.freeze({
      text: this.text(),
      bytes: this.bytes,
      maxBytes: this.maxBytes,
      truncated: this.truncated,
    });
  }

  clear() { this.chunks.length = 0; this.bytes = 0; this.truncated = false; return this; }
}

export function createMemoryOutput(options = {}) { return new BoundedMemoryOutput(options); }
export default BoundedMemoryOutput;
