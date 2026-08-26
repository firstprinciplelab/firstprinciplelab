'use strict';

import { Buffer } from 'node:buffer';
import { FRAME_TYPE, isKnownFrameType } from './Framer.js';
import { TcpProtocolError } from '../errors/TcpError.js';

const LEN_BYTES = 4;

export class FrameParser {
  constructor(options = {}) {
    this.mode = options.mode || 'auto';
    if (!['v1', 'v2', 'auto'].includes(this.mode)) throw new TypeError(`Invalid frame parser mode: ${this.mode}`);
    this.maxFrameSize = Number.isFinite(options.maxFrameSize) ? options.maxFrameSize : 8 * 1024 * 1024;
    this.maxFramesPerPush = Number.isFinite(options.maxFramesPerPush) ? Math.max(1, options.maxFramesPerPush) : 100_000;
    this.onFrame = typeof options.onFrame === 'function' ? options.onFrame : null;
    this.onError = typeof options.onError === 'function' ? options.onError : null;
    this._lenBuf = Buffer.allocUnsafe(LEN_BYTES);
    this.frames = 0;
    this.bytes = 0;
    this.reset();
  }

  reset() {
    this._state = 0;
    this._lenOff = 0;
    this._expected = 0;
    this._frameMode = null;
    this._type = FRAME_TYPE.JSON;
    this._payloadBuf = null;
    this._payloadOff = 0;
    this._v1PrefixByte = null;
  }

  get bufferedBytes() { return this._lenOff + this._payloadOff + (this._v1PrefixByte == null ? 0 : 1); }

  push(chunk) {
    if (!chunk || chunk.length === 0) return 0;
    this.bytes += chunk.length;
    let index = 0;
    let emitted = 0;
    try {
      while (index < chunk.length) {
        if (emitted >= this.maxFramesPerPush) throw new TcpProtocolError('Maximum frames per chunk exceeded', { code: 'TCP_FRAMES_PER_CHUNK_EXCEEDED', meta: { maxFramesPerPush: this.maxFramesPerPush } });
        if (this._state === 0) {
          const take = Math.min(LEN_BYTES - this._lenOff, chunk.length - index);
          chunk.copy(this._lenBuf, this._lenOff, index, index + take);
          this._lenOff += take; index += take;
          if (this._lenOff < LEN_BYTES) continue;
          this._expected = this._lenBuf.readUInt32BE(0);
          if (this._expected > this.maxFrameSize) throw new TcpProtocolError(`Frame too large: ${this._expected}`, { code: 'TCP_FRAME_TOO_LARGE', meta: { length: this._expected, maxFrameSize: this.maxFrameSize } });
          if (this.mode === 'v1') { this._frameMode = 'v1'; this._type = FRAME_TYPE.JSON; this._state = 2; }
          else this._state = 1;
          if (this.mode === 'v1' && this._expected === 0) { this._emit(Buffer.alloc(0)); emitted++; continue; }
        }

        if (this._state === 1) {
          if (index >= chunk.length) continue;
          const byte = chunk[index++];
          if (this.mode === 'v2') {
            if (!isKnownFrameType(byte)) throw new TcpProtocolError(`Unknown frame type: ${byte}`, { code: 'TCP_UNKNOWN_FRAME_TYPE', meta: { type: byte } });
            this._frameMode = 'v2'; this._type = byte;
          } else if (isKnownFrameType(byte)) {
            this._frameMode = 'v2'; this._type = byte;
          } else {
            this._frameMode = 'v1'; this._type = FRAME_TYPE.JSON; this._v1PrefixByte = byte;
          }
          this._state = 2;
          if (this._expected === 0) { this._emit(Buffer.alloc(0)); emitted++; continue; }
        }

        if (this._state === 2) {
          if (this._payloadBuf === null && this._v1PrefixByte === null && chunk.length - index >= this._expected) {
            const payload = chunk.subarray(index, index + this._expected);
            index += this._expected; this._emit(payload); emitted++; continue;
          }
          if (this._payloadBuf === null) {
            this._payloadBuf = Buffer.allocUnsafe(this._expected);
            if (this._v1PrefixByte !== null) { this._payloadBuf[0] = this._v1PrefixByte; this._payloadOff = 1; this._v1PrefixByte = null; }
          }
          const take = Math.min(this._expected - this._payloadOff, chunk.length - index);
          chunk.copy(this._payloadBuf, this._payloadOff, index, index + take);
          this._payloadOff += take; index += take;
          if (this._payloadOff < this._expected) continue;
          this._emit(this._payloadBuf); emitted++;
        }
      }
    } catch (error) {
      this.onError?.(error);
      throw error;
    }
    return emitted;
  }

  _emit(payload) {
    const type = this._type;
    const mode = this._frameMode;
    this.frames++;
    this.reset();
    this.onFrame?.(payload, type, { mode, owned: payload.byteOffset === 0 && payload.byteLength === payload.buffer.byteLength });
  }
}
