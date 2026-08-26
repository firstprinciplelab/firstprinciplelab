'use strict';

// src/ws/core/receiver.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { STATE, OPCODES, MAX_PAYLOAD } from './constants.js';

/**
 * FrameReceiver
 * -----------------------------------------------------------------------------
 * Production-grade RFC6455 frame parser for RawNode WebSocket connections.
 *
 * Design goals:
 * - zero external dependencies
 * - no Buffer.concat() in the hot ingest path
 * - strict RFC6455 validation
 * - bounded memory
 * - bounded synchronous work per tick
 * - server-safe masking defaults
 * - compression-aware RSV1 policy
 * - backward-compatible `frame` event shape
 *
 * Emits:
 * - frame: { fin, rsv1, rsv2, rsv3, opcode, masked, payload, length }
 * - error: Error with { code, closeCode, reason, state, opcode, payloadLength }
 * - backpressure: { bufferedBytes, maxBufferBytes }
 */

const EMPTY_BUFFER = Buffer.alloc(0);

const FRAME = Object.freeze({
  FIN: 0x80,
  RSV1: 0x40,
  RSV2: 0x20,
  RSV3: 0x10,
  OPCODE: 0x0f,
  MASK: 0x80,
  LEN: 0x7f,
});

const LENGTH = Object.freeze({
  SMALL_MAX: 125,
  EXT_16: 126,
  EXT_64: 127,
  UINT16_MAX: 0xffff,
  UINT63_MAX: 0x7fffffffffffffffn,
});

const CLOSE = Object.freeze({
  NORMAL: 1000,
  PROTOCOL_ERROR: 1002,
  UNSUPPORTED_DATA: 1003,
  INVALID_PAYLOAD: 1007,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
});

const ERROR = Object.freeze({
  BAD_CHUNK: 'WS_RECEIVER_BAD_CHUNK',
  BUFFER_OVERFLOW: 'WS_RECEIVER_BUFFER_OVERFLOW',
  UNMASKED_CLIENT_FRAME: 'WS_RECEIVER_UNMASKED_CLIENT_FRAME',
  MASKED_SERVER_FRAME: 'WS_RECEIVER_MASKED_SERVER_FRAME',
  INVALID_OPCODE: 'WS_RECEIVER_INVALID_OPCODE',
  INVALID_RSV: 'WS_RECEIVER_INVALID_RSV',
  CONTROL_FRAME_FRAGMENTED: 'WS_RECEIVER_CONTROL_FRAME_FRAGMENTED',
  CONTROL_FRAME_TOO_LARGE: 'WS_RECEIVER_CONTROL_FRAME_TOO_LARGE',
  NON_MINIMAL_LENGTH: 'WS_RECEIVER_NON_MINIMAL_LENGTH',
  PAYLOAD_TOO_LARGE: 'WS_RECEIVER_PAYLOAD_TOO_LARGE',
  CONTINUATION_WITHOUT_FRAGMENT: 'WS_RECEIVER_CONTINUATION_WITHOUT_FRAGMENT',
  DATA_FRAME_DURING_FRAGMENT: 'WS_RECEIVER_DATA_FRAME_DURING_FRAGMENT',
  BAD_CLOSE_PAYLOAD: 'WS_RECEIVER_BAD_CLOSE_PAYLOAD',
  BAD_CLOSE_CODE: 'WS_RECEIVER_BAD_CLOSE_CODE',
});

const VALID_OPCODES = new Set([
  OPCODES.CONTINUATION,
  OPCODES.TEXT,
  OPCODES.BINARY,
  OPCODES.CLOSE,
  OPCODES.PING,
  OPCODES.PONG,
]);

const CONTROL_OPCODES = new Set([
  OPCODES.CLOSE,
  OPCODES.PING,
  OPCODES.PONG,
]);

const DATA_OPCODES = new Set([
  OPCODES.CONTINUATION,
  OPCODES.TEXT,
  OPCODES.BINARY,
]);

const UNSENDABLE_CLOSE_CODES = new Set([
  1005,
  1006,
  1015,
]);

const RESERVED_CLOSE_CODES = new Set([
  1004,
]);

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function toNonNegativeInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.trunc(n);
}

function isControlOpcode(opcode) {
  return CONTROL_OPCODES.has(opcode);
}

function isDataOpcode(opcode) {
  return DATA_OPCODES.has(opcode);
}

function isValidCloseCode(code) {
  if (!Number.isInteger(code)) return false;
  if (code < 1000 || code > 4999) return false;
  if (UNSENDABLE_CLOSE_CODES.has(code)) return false;
  if (RESERVED_CLOSE_CODES.has(code)) return false;

  // 1016-2999 are reserved / unregistered for app payload use.
  if (code >= 1016 && code <= 2999) return false;

  return true;
}

function createReceiverError(receiver, message, closeCode, code) {
  const err = new Error(message);

  err.name = 'FrameReceiverError';
  err.code = code;
  err.closeCode = closeCode;
  err.reason = message;

  err.state = receiver.state;
  err.opcode = receiver.opcode;
  err.payloadLength = receiver.payloadLength;
  err.bufferedBytes = receiver.bufferedBytes;

  return err;
}

export class FrameReceiver extends EventEmitter {
  /**
   * @param {object} [options]
   * @param {number} [options.maxPayload] Maximum accepted frame payload bytes.
   * @param {number} [options.maxBufferBytes] Maximum queued raw bytes before parsing catches up.
   * @param {boolean} [options.requireMask=true] Server mode: client frames must be masked.
   * @param {boolean} [options.rejectMasked=false] Client mode: server frames must not be masked.
   * @param {boolean} [options.allowRsv1=false] Allow RSV1 for negotiated permessage-deflate.
   * @param {number} [options.maxFramesPerTick=4096] Yield after this many emitted frames.
   */
  constructor(options = {}) {
    super();

    this.maxPayload = toPositiveInt(options.maxPayload, MAX_PAYLOAD);
    this.maxPayloadBigInt = BigInt(this.maxPayload);

    this.maxBufferBytes = toPositiveInt(
      options.maxBufferBytes ?? options.receiverBufferMaxBytes,
      this.maxPayload + 16 * 1024
    );

    this.requireMask = options.requireMask !== false;
    this.rejectMasked = options.rejectMasked === true;
    this.allowRsv1 = options.allowRsv1 === true;

    this.maxFramesPerTick = toPositiveInt(options.maxFramesPerTick, 4096);

    // Chunk queue. This avoids Buffer.concat() for every TCP chunk.
    this._chunks = [];
    this._head = 0;
    this._offset = 0;
    this._bufferedBytes = 0;

    // Parser scheduling.
    this._draining = false;
    this._scheduled = false;
    this.closed = false;

    // Fragmentation state at the receiver layer.
    this._fragmentedOpcode = null;

    // Public parser state kept compatible with the old implementation.
    this.state = STATE.READ_HEADER;
    this._resetFrame();

    this.stats = {
      frames: 0,
      dataFrames: 0,
      controlFrames: 0,
      payloadBytes: 0,
      rawBytes: 0,
      errors: 0,
      maxBufferedBytes: 0,
      yields: 0,
    };
  }

  /**
   * Compatibility accessor for old code that may inspect receiver.buffer.
   * Avoid using this in hot paths because it materializes queued chunks.
   */
  get buffer() {
    if (this._bufferedBytes === 0) return EMPTY_BUFFER;

    const first = this._chunks[this._head];
    if (first && this._head === this._chunks.length - 1) {
      return first.subarray(this._offset);
    }

    const out = Buffer.allocUnsafe(this._bufferedBytes);
    let pos = 0;

    for (let i = this._head; i < this._chunks.length; i++) {
      const chunk = this._chunks[i];
      const start = i === this._head ? this._offset : 0;
      const len = chunk.length - start;
      if (len <= 0) continue;

      chunk.copy(out, pos, start);
      pos += len;
    }

    return out;
  }

  get bufferedBytes() {
    return this._bufferedBytes;
  }

  /**
   * Ingests a raw TCP chunk.
   *
   * @param {Buffer|Uint8Array|ArrayBuffer} chunk
   * @returns {boolean} false when receiver is closed after a protocol error.
   */
  process(chunk) {
    if (this.closed) return false;
    if (chunk == null) return true;

    let buf;

    if (Buffer.isBuffer(chunk)) {
      buf = chunk;
    } else if (chunk instanceof Uint8Array) {
      buf = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    } else if (chunk instanceof ArrayBuffer) {
      buf = Buffer.from(chunk);
    } else {
      return this._fail(
        'Invalid WebSocket input chunk',
        CLOSE.PROTOCOL_ERROR,
        ERROR.BAD_CHUNK
      );
    }

    if (buf.length === 0) return true;

    this._chunks.push(buf);
    this._bufferedBytes += buf.length;
    this.stats.rawBytes += buf.length;

    if (this._bufferedBytes > this.stats.maxBufferedBytes) {
      this.stats.maxBufferedBytes = this._bufferedBytes;
    }

    if (this._bufferedBytes > this.maxBufferBytes) {
      this.emit('backpressure', {
        bufferedBytes: this._bufferedBytes,
        maxBufferBytes: this.maxBufferBytes,
      });

      return this._fail(
        'WebSocket receiver buffer exceeded',
        CLOSE.MESSAGE_TOO_BIG,
        ERROR.BUFFER_OVERFLOW
      );
    }

    this._drain();
    return !this.closed;
  }

  /**
   * Reset parser state and clear queued data.
   * Useful for tests and controlled connection reuse.
   */
  reset() {
    this.closed = false;
    this.state = STATE.READ_HEADER;

    this._chunks = [];
    this._head = 0;
    this._offset = 0;
    this._bufferedBytes = 0;
    this._fragmentedOpcode = null;
    this._scheduled = false;
    this._draining = false;

    this._resetFrame();

    return this;
  }

  /**
   * Permanently close the receiver and release queued buffers.
   */
  destroy() {
    this.closed = true;

    this._chunks = [];
    this._head = 0;
    this._offset = 0;
    this._bufferedBytes = 0;
    this._scheduled = false;
    this._draining = false;

    this._resetFrame();

    return this;
  }

  /**
   * Lightweight metrics snapshot for debugging / observability.
   */
  snapshot() {
    return {
      state: this.state,
      closed: this.closed,
      bufferedBytes: this._bufferedBytes,
      fragmented: this._fragmentedOpcode !== null,
      fragmentedOpcode: this._fragmentedOpcode,
      currentOpcode: this.opcode,
      currentPayloadLength: this.payloadLength,
      maxPayload: this.maxPayload,
      maxBufferBytes: this.maxBufferBytes,
      stats: { ...this.stats },
    };
  }

  _resetFrame() {
    this.fin = false;
    this.rsv1 = false;
    this.rsv2 = false;
    this.rsv3 = false;

    this.opcode = 0;
    this.masked = false;
    this.payloadLength = 0;
    this.maskingKey = null;
    this.extLenBytes = 0;
    this.initialPayloadLength = 0;

    this._mask0 = 0;
    this._mask1 = 0;
    this._mask2 = 0;
    this._mask3 = 0;
  }

  _drain() {
    if (this.closed || this._draining) return;

    this._draining = true;

    let emittedThisTick = 0;
    let shouldYield = false;

    try {
      while (!this.closed) {
        if (this.state === STATE.READ_HEADER) {
          if (this._bufferedBytes < 2) break;

          const byte0 = this._peekByte(0);
          const byte1 = this._peekByte(1);
          this._consume(2);

          if (!this._readHeader(byte0, byte1)) break;
          continue;
        }

        if (this.state === STATE.READ_EXT_LENGTH) {
          if (this._bufferedBytes < this.extLenBytes) break;

          const ext = this._readBytes(this.extLenBytes);
          if (!ext) break;

          if (!this._readExtendedLength(ext)) break;
          continue;
        }

        if (this.state === STATE.READ_MASK) {
          if (this._bufferedBytes < 4) break;

          const mask = this._readBytes(4);
          if (!mask) break;

          this.maskingKey = mask;
          this._mask0 = mask[0];
          this._mask1 = mask[1];
          this._mask2 = mask[2];
          this._mask3 = mask[3];

          this.state = STATE.READ_PAYLOAD;
          continue;
        }

        if (this.state === STATE.READ_PAYLOAD) {
          if (this._bufferedBytes < this.payloadLength) break;

          const payload = this.masked
            ? this._readMaskedPayload(this.payloadLength)
            : this._readBytes(this.payloadLength);

          if (!payload) break;

          if (!this._emitFrame(payload)) break;

          emittedThisTick++;

          if (emittedThisTick >= this.maxFramesPerTick && this._bufferedBytes > 0) {
            shouldYield = true;
            this.stats.yields++;
            break;
          }

          continue;
        }

        return this._fail(
          'Invalid WebSocket receiver state',
          CLOSE.PROTOCOL_ERROR,
          'WS_RECEIVER_INVALID_STATE'
        );
      }
    } finally {
      this._draining = false;
    }

    if (shouldYield && !this.closed) {
      this._scheduleDrain();
    }
  }

  _scheduleDrain() {
    if (this._scheduled || this.closed) return;

    this._scheduled = true;

    setImmediate(() => {
      this._scheduled = false;
      this._drain();
    });
  }

  _readHeader(byte0, byte1) {
    this.fin = (byte0 & FRAME.FIN) === FRAME.FIN;
    this.rsv1 = (byte0 & FRAME.RSV1) === FRAME.RSV1;
    this.rsv2 = (byte0 & FRAME.RSV2) === FRAME.RSV2;
    this.rsv3 = (byte0 & FRAME.RSV3) === FRAME.RSV3;

    this.opcode = byte0 & FRAME.OPCODE;
    this.masked = (byte1 & FRAME.MASK) === FRAME.MASK;
    this.initialPayloadLength = byte1 & FRAME.LEN;

    if (!VALID_OPCODES.has(this.opcode)) {
      return this._fail(
        'Invalid WebSocket opcode',
        CLOSE.PROTOCOL_ERROR,
        ERROR.INVALID_OPCODE
      );
    }

    if (this.rsv2 || this.rsv3) {
      return this._fail(
        'Invalid WebSocket RSV bit',
        CLOSE.PROTOCOL_ERROR,
        ERROR.INVALID_RSV
      );
    }

    if (this.rsv1 && !this.allowRsv1) {
      return this._fail(
        'WebSocket RSV1 set without negotiated extension',
        CLOSE.PROTOCOL_ERROR,
        ERROR.INVALID_RSV
      );
    }

    if (this.rsv1 && this.opcode === OPCODES.CONTINUATION) {
      return this._fail(
        'WebSocket RSV1 is only valid on the first compressed frame',
        CLOSE.PROTOCOL_ERROR,
        ERROR.INVALID_RSV
      );
    }

    if (this.requireMask && !this.masked) {
      return this._fail(
        'Client WebSocket frame was not masked',
        CLOSE.PROTOCOL_ERROR,
        ERROR.UNMASKED_CLIENT_FRAME
      );
    }

    if (this.rejectMasked && this.masked) {
      return this._fail(
        'Server WebSocket frame must not be masked',
        CLOSE.PROTOCOL_ERROR,
        ERROR.MASKED_SERVER_FRAME
      );
    }

    if (!this._validateFragmentHeader()) {
      return false;
    }

    if (isControlOpcode(this.opcode)) {
      if (!this.fin) {
        return this._fail(
          'WebSocket control frame cannot be fragmented',
          CLOSE.PROTOCOL_ERROR,
          ERROR.CONTROL_FRAME_FRAGMENTED
        );
      }

      if (this.rsv1) {
        return this._fail(
          'WebSocket control frame cannot use RSV1',
          CLOSE.PROTOCOL_ERROR,
          ERROR.INVALID_RSV
        );
      }

      if (this.initialPayloadLength > LENGTH.SMALL_MAX) {
        return this._fail(
          'WebSocket control frame payload exceeded 125 bytes',
          CLOSE.PROTOCOL_ERROR,
          ERROR.CONTROL_FRAME_TOO_LARGE
        );
      }
    }

    if (this.initialPayloadLength === LENGTH.EXT_16) {
      this.payloadLength = 0;
      this.extLenBytes = 2;
      this.state = STATE.READ_EXT_LENGTH;
      return true;
    }

    if (this.initialPayloadLength === LENGTH.EXT_64) {
      this.payloadLength = 0;
      this.extLenBytes = 8;
      this.state = STATE.READ_EXT_LENGTH;
      return true;
    }

    this.payloadLength = this.initialPayloadLength;

    if (!this._validatePayloadLength()) {
      return false;
    }

    this.state = this.masked ? STATE.READ_MASK : STATE.READ_PAYLOAD;
    return true;
  }

  _readExtendedLength(ext) {
    if (this.extLenBytes === 2) {
      this.payloadLength = ext.readUInt16BE(0);

      if (this.payloadLength < LENGTH.EXT_16) {
        return this._fail(
          'WebSocket payload length used non-minimal 16-bit encoding',
          CLOSE.PROTOCOL_ERROR,
          ERROR.NON_MINIMAL_LENGTH
        );
      }
    } else {
      const len64 = ext.readBigUInt64BE(0);

      if (len64 > LENGTH.UINT63_MAX) {
        return this._fail(
          'WebSocket 64-bit payload length exceeded uint63 domain',
          CLOSE.MESSAGE_TOO_BIG,
          ERROR.PAYLOAD_TOO_LARGE
        );
      }

      if (len64 > this.maxPayloadBigInt) {
        return this._fail(
          'WebSocket payload exceeded configured maximum',
          CLOSE.MESSAGE_TOO_BIG,
          ERROR.PAYLOAD_TOO_LARGE
        );
      }

      if (len64 <= BigInt(LENGTH.UINT16_MAX)) {
        return this._fail(
          'WebSocket payload length used non-minimal 64-bit encoding',
          CLOSE.PROTOCOL_ERROR,
          ERROR.NON_MINIMAL_LENGTH
        );
      }

      this.payloadLength = Number(len64);
    }

    if (!this._validatePayloadLength()) {
      return false;
    }

    this.state = this.masked ? STATE.READ_MASK : STATE.READ_PAYLOAD;
    return true;
  }

  _validatePayloadLength() {
    if (this.payloadLength > this.maxPayload) {
      return this._fail(
        'WebSocket payload exceeded configured maximum',
        CLOSE.MESSAGE_TOO_BIG,
        ERROR.PAYLOAD_TOO_LARGE
      );
    }

    if (isControlOpcode(this.opcode) && this.payloadLength > LENGTH.SMALL_MAX) {
      return this._fail(
        'WebSocket control frame payload exceeded 125 bytes',
        CLOSE.PROTOCOL_ERROR,
        ERROR.CONTROL_FRAME_TOO_LARGE
      );
    }

    return true;
  }

  _validateFragmentHeader() {
    if (!isDataOpcode(this.opcode)) return true;

    if (this.opcode === OPCODES.CONTINUATION) {
      if (this._fragmentedOpcode === null) {
        return this._fail(
          'WebSocket continuation frame without active fragmented message',
          CLOSE.PROTOCOL_ERROR,
          ERROR.CONTINUATION_WITHOUT_FRAGMENT
        );
      }

      return true;
    }

    if (this._fragmentedOpcode !== null) {
      return this._fail(
        'WebSocket data frame started before fragmented message completed',
        CLOSE.PROTOCOL_ERROR,
        ERROR.DATA_FRAME_DURING_FRAGMENT
      );
    }

    return true;
  }

  _emitFrame(payload) {
    if (this.opcode === OPCODES.CLOSE && !this._validateClosePayload(payload)) {
      return false;
    }

    const frame = {
      fin: this.fin,
      rsv1: this.rsv1,
      rsv2: this.rsv2,
      rsv3: this.rsv3,
      opcode: this.opcode,
      masked: this.masked,
      payload,
      length: payload.length,
    };

    this._commitFragmentState(frame);

    this.stats.frames++;
    this.stats.payloadBytes += payload.length;

    if (isControlOpcode(frame.opcode)) {
      this.stats.controlFrames++;
    } else {
      this.stats.dataFrames++;
    }

    this.emit('frame', frame);

    this.state = STATE.READ_HEADER;
    this._resetFrame();

    return !this.closed;
  }

  _commitFragmentState(frame) {
    if (frame.opcode === OPCODES.CONTINUATION) {
      if (frame.fin) {
        this._fragmentedOpcode = null;
      }

      return;
    }

    if (frame.opcode === OPCODES.TEXT || frame.opcode === OPCODES.BINARY) {
      if (!frame.fin) {
        this._fragmentedOpcode = frame.opcode;
      }
    }
  }

  _validateClosePayload(payload) {
    if (payload.length === 0) return true;

    if (payload.length === 1) {
      return this._fail(
        'WebSocket close frame payload must be empty or include a 2-byte code',
        CLOSE.PROTOCOL_ERROR,
        ERROR.BAD_CLOSE_PAYLOAD
      );
    }

    const code = payload.readUInt16BE(0);

    if (!isValidCloseCode(code)) {
      return this._fail(
        'Invalid WebSocket close code',
        CLOSE.PROTOCOL_ERROR,
        ERROR.BAD_CLOSE_CODE
      );
    }

    return true;
  }

  _peekByte(index) {
    let remaining = index;

    for (let i = this._head; i < this._chunks.length; i++) {
      const chunk = this._chunks[i];
      const start = i === this._head ? this._offset : 0;
      const available = chunk.length - start;

      if (remaining < available) {
        return chunk[start + remaining];
      }

      remaining -= available;
    }

    return -1;
  }

  _readBytes(length) {
    if (length === 0) return EMPTY_BUFFER;
    if (this._bufferedBytes < length) return null;

    const first = this._chunks[this._head];

    if (first) {
      const available = first.length - this._offset;

      if (length <= available) {
        const out = first.subarray(this._offset, this._offset + length);
        this._consume(length);
        return out;
      }
    }

    const out = Buffer.allocUnsafe(length);
    let copied = 0;
    let remaining = length;

    while (remaining > 0) {
      const chunk = this._chunks[this._head];
      const start = this._offset;
      const available = chunk.length - start;
      const take = Math.min(available, remaining);

      chunk.copy(out, copied, start, start + take);

      copied += take;
      remaining -= take;

      this._consume(take);
    }

    return out;
  }

  _readMaskedPayload(length) {
    if (length === 0) return EMPTY_BUFFER;
    if (this._bufferedBytes < length) return null;

    const out = Buffer.allocUnsafe(length);

    let written = 0;
    let remaining = length;

    const m0 = this._mask0;
    const m1 = this._mask1;
    const m2 = this._mask2;
    const m3 = this._mask3;

    while (remaining > 0) {
      const chunk = this._chunks[this._head];
      const start = this._offset;
      const available = chunk.length - start;
      const take = Math.min(available, remaining);

      let sourceIndex = start;
      let targetIndex = written;
      const end = start + take;

      while (sourceIndex < end) {
        const phase = targetIndex & 3;

        if (phase === 0) out[targetIndex++] = chunk[sourceIndex++] ^ m0;
        else if (phase === 1) out[targetIndex++] = chunk[sourceIndex++] ^ m1;
        else if (phase === 2) out[targetIndex++] = chunk[sourceIndex++] ^ m2;
        else out[targetIndex++] = chunk[sourceIndex++] ^ m3;
      }

      written += take;
      remaining -= take;

      this._consume(take);
    }

    return out;
  }

  _consume(length) {
    if (length <= 0) return;

    this._bufferedBytes -= length;

    let remaining = length;

    while (remaining > 0) {
      const chunk = this._chunks[this._head];

      if (!chunk) {
        this._offset = 0;
        this._bufferedBytes = 0;
        return;
      }

      const available = chunk.length - this._offset;

      if (remaining < available) {
        this._offset += remaining;
        return;
      }

      remaining -= available;
      this._head++;
      this._offset = 0;
    }

    if (this._head > 64 && this._head * 2 > this._chunks.length) {
      this._chunks = this._chunks.slice(this._head);
      this._head = 0;
    }

    if (this._head >= this._chunks.length) {
      this._chunks = [];
      this._head = 0;
      this._offset = 0;
    }
  }

  _fail(message, closeCode = CLOSE.PROTOCOL_ERROR, code = 'WS_RECEIVER_ERROR') {
    if (this.closed) return false;

    this.closed = true;
    this.stats.errors++;

    const err = createReceiverError(this, message, closeCode, code);

    this._chunks = [];
    this._head = 0;
    this._offset = 0;
    this._bufferedBytes = 0;

    this.emit('error', err);

    return false;
  }
}

export default FrameReceiver;
