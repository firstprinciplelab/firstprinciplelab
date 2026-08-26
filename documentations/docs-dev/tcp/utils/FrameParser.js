'use strict';

// src/submodules/tcp/utils/FrameParser.js
import { Buffer } from 'node:buffer';
import { FRAME_TYPE } from './Framer.js';

// V1: [len:4][payload:len]
// V2: [len:4][type:1][payload:len]
const LEN_BYTES = 4;

function isKnownTypeByte(b) {
  return (
    b === FRAME_TYPE.JSON ||
    b === FRAME_TYPE.BINARY ||
    b === FRAME_TYPE.CONTROL
  );
}

/**
 * Streaming frame parser (no Buffer.concat in the hot path).
 *
 * options:
 * - mode: 'v1' | 'v2' | 'auto'   (auto is safe for JSON-first payloads)
 * - maxFrameSize: bytes (default 8MB)
 * - onFrame(payloadBuf, typeByte)
 */
export class FrameParser {
  constructor(options = {}) {
    this.mode = options.mode || 'auto';
    this.maxFrameSize = Number.isFinite(options.maxFrameSize)
      ? options.maxFrameSize
      : 8 * 1024 * 1024;

    this.onFrame = typeof options.onFrame === 'function' ? options.onFrame : null;

    this._lenBuf = Buffer.allocUnsafe(LEN_BYTES);
    this.reset();
  }

  reset() {
    this._state = 0; // 0=LEN, 1=TYPE, 2=PAYLOAD
    this._lenOff = 0;
    this._expected = 0;

    this._frameMode = null; // 'v1' | 'v2'
    this._type = FRAME_TYPE.JSON;

    this._payloadBuf = null;
    this._payloadOff = 0;

    this._v1PrefixByte = null; // for auto-detected v1 (we already consumed 1 byte)
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) return;

    let i = 0;
    while (i < chunk.length) {
      // 1) Read length (4 bytes)
      if (this._state === 0) {
        const need = LEN_BYTES - this._lenOff;
        const take = Math.min(need, chunk.length - i);

        chunk.copy(this._lenBuf, this._lenOff, i, i + take);
        this._lenOff += take;
        i += take;

        if (this._lenOff < LEN_BYTES) continue;

        this._expected = this._lenBuf.readUInt32BE(0);

        if (this._expected > this.maxFrameSize) {
          throw new Error(`FRAME_TOO_LARGE:${this._expected}`);
        }

        if (this.mode === 'v1') {
          this._frameMode = 'v1';
          this._type = FRAME_TYPE.JSON;
          this._state = 2;
        } else {
          // v2 or auto: read type byte next
          this._state = 1;
        }
      }

      // 2) Read type (v2 or auto)
      if (this._state === 1) {
        if (i >= chunk.length) continue;

        const b = chunk[i++];

        if (this.mode === 'v2') {
          if (!isKnownTypeByte(b)) throw new Error(`UNKNOWN_FRAME_TYPE:${b}`);
          this._frameMode = 'v2';
          this._type = b;
          this._state = 2;
        } else {
          // auto: if byte looks like a type, treat as v2; otherwise treat as v1 and that byte is payload[0]
          if (isKnownTypeByte(b)) {
            this._frameMode = 'v2';
            this._type = b;
            this._state = 2;
          } else {
            this._frameMode = 'v1';
            this._type = FRAME_TYPE.JSON;
            this._v1PrefixByte = b;
            this._state = 2;
          }
        }

        // Empty payload
        if (this._expected === 0) {
          if (this.onFrame) this.onFrame(Buffer.alloc(0), this._type);
          this.reset();
          continue;
        }
      }

      // 3) Read payload
      if (this._state === 2) {
        // Fast path: if we are aligned and have the entire payload, slice without copying.
        if (
          this._payloadBuf === null &&
          this._v1PrefixByte === null &&
          (chunk.length - i) >= this._expected
        ) {
          const payload = chunk.subarray(i, i + this._expected);
          i += this._expected;

          if (this.onFrame) this.onFrame(payload, this._type);
          this.reset();
          continue;
        }

        // Allocate if needed
        if (this._payloadBuf === null) {
          this._payloadBuf = Buffer.allocUnsafe(this._expected);
          this._payloadOff = 0;

          // If auto-detected v1, we already consumed 1 payload byte
          if (this._v1PrefixByte !== null) {
            this._payloadBuf[0] = this._v1PrefixByte;
            this._payloadOff = 1;
            this._v1PrefixByte = null;
          }
        }

        const remaining = this._expected - this._payloadOff;
        const take = Math.min(remaining, chunk.length - i);

        chunk.copy(this._payloadBuf, this._payloadOff, i, i + take);
        this._payloadOff += take;
        i += take;

        if (this._payloadOff < this._expected) continue;

        if (this.onFrame) this.onFrame(this._payloadBuf, this._type);
        this.reset();
      }
    }
  }
}
