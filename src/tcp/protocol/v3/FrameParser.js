'use strict';
import { V3_HEADER_SIZE, decodeV3Header, checksum32 } from './FrameHeader.js';

export class V3FrameParser {
  constructor(options = {}) {
    this.maxFrameSize = Number(options.maxFrameSize) || 8 * 1024 * 1024;
    this.verifyChecksum = options.verifyChecksum !== false;
    this.onFrame = typeof options.onFrame === 'function' ? options.onFrame : null;
    this._header = Buffer.allocUnsafe(V3_HEADER_SIZE);
    this.reset();
  }
  reset() { this._headerOffset = 0; this._meta = null; this._body = null; this._bodyOffset = 0; }
  push(chunk) {
    let offset = 0;
    while (offset < chunk.length) {
      if (!this._meta) {
        const take = Math.min(V3_HEADER_SIZE - this._headerOffset, chunk.length - offset);
        chunk.copy(this._header, this._headerOffset, offset, offset + take);
        this._headerOffset += take; offset += take;
        if (this._headerOffset < V3_HEADER_SIZE) continue;
        this._meta = decodeV3Header(this._header);
        if (this._meta.payloadLength > this.maxFrameSize) throw new Error(`V3_FRAME_TOO_LARGE:${this._meta.payloadLength}`);
        if (this._meta.payloadLength === 0) { this._emit(Buffer.alloc(0)); continue; }
      }
      const expected = this._meta.payloadLength;
      if (!this._body && this._bodyOffset === 0 && chunk.length - offset >= expected) {
        const body = chunk.subarray(offset, offset + expected); offset += expected; this._emit(body); continue;
      }
      if (!this._body) this._body = Buffer.allocUnsafe(expected);
      const take = Math.min(expected - this._bodyOffset, chunk.length - offset);
      chunk.copy(this._body, this._bodyOffset, offset, offset + take);
      this._bodyOffset += take; offset += take;
      if (this._bodyOffset === expected) this._emit(this._body);
    }
  }
  _emit(body) {
    const meta = this._meta;
    if (this.verifyChecksum && meta.checksum && checksum32(body) !== meta.checksum) {
      this.reset(); throw new Error('V3_CHECKSUM_MISMATCH');
    }
    this.onFrame?.(body, meta);
    this.reset();
  }
}
export default V3FrameParser;
