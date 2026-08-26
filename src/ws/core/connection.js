'use strict';
// src/ws/core/connection.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';

import { FrameReceiver } from './receiver.js';
import { OPCODES, MAX_PAYLOAD } from './constants.js';
import { createPerMessageDeflate } from './compressor.js';

/**
 * RawNode WebSocket Connection Core
 * ---------------------------------------------------------------------------
 * Enterprise-grade RFC6455 runtime connection.
 *
 * Compatibility:
 * - constructor(socket, head, extensions = '', options = {}) remains stable.
 * - send(data, options) remains sync and returns boolean.
 * - message event remains: ("string", false) for text, (Buffer, true) for binary.
 * - close(code, reason), ping(), pong(), terminate(), sendFrame() remain available.
 *
 * Production upgrades:
 * - ordered inbound frame processing
 * - ordered outbound send queue
 * - backpressure-aware writes
 * - bounded inbound/outbound queues
 * - compression session integration
 * - strict text UTF-8 validation
 * - close-frame parsing and close-code validation
 * - heartbeat miss policy
 * - lifecycle metrics and snapshots
 * - safe cleanup with no post-close EPIPE crash
 */

export const WS_CONNECTION_STATE = Object.freeze({
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3
});

export const WS_CONNECTION_STATE_NAME = Object.freeze({
  [WS_CONNECTION_STATE.CONNECTING]: 'CONNECTING',
  [WS_CONNECTION_STATE.OPEN]: 'OPEN',
  [WS_CONNECTION_STATE.CLOSING]: 'CLOSING',
  [WS_CONNECTION_STATE.CLOSED]: 'CLOSED'
});

export const CONNECTION_ERROR = Object.freeze({
  BAD_SEND_PAYLOAD: 'WS_CONNECTION_BAD_SEND_PAYLOAD',
  INBOUND_QUEUE_OVERFLOW: 'WS_CONNECTION_INBOUND_QUEUE_OVERFLOW',
  OUTBOUND_QUEUE_OVERFLOW: 'WS_CONNECTION_OUTBOUND_QUEUE_OVERFLOW',
  PROTOCOL_ERROR: 'WS_CONNECTION_PROTOCOL_ERROR',
  COMPRESSION_ERROR: 'WS_CONNECTION_COMPRESSION_ERROR',
  WRITE_ERROR: 'WS_CONNECTION_WRITE_ERROR',
  INVALID_TEXT: 'WS_CONNECTION_INVALID_TEXT',
  INVALID_CLOSE_FRAME: 'WS_CONNECTION_INVALID_CLOSE_FRAME',
  HEARTBEAT_TIMEOUT: 'WS_CONNECTION_HEARTBEAT_TIMEOUT',
  SOCKET_ERROR: 'WS_CONNECTION_SOCKET_ERROR',
  INTERNAL_ERROR: 'WS_CONNECTION_INTERNAL_ERROR'
});

export const DEFAULT_CONNECTION_OPTIONS = Object.freeze({
  maxPayload: MAX_PAYLOAD,
  maxMessageBytes: MAX_PAYLOAD,

  receiverBufferMaxBytes: MAX_PAYLOAD + 16 * 1024,
  receiverMaxFramesPerTick: 4096,

  incomingFrameQueueMax: 8192,
  incomingFrameQueueMaxBytes: 8 * 1024 * 1024,

  outgoingHighWaterMark: 4 * 1024 * 1024,
  outgoingQueueMaxMessages: 16_384,

  writeChunkSize: 16 * 1024,

  compressThresholdBytes: 1024,

  heartbeatIntervalMs: 30_000,
  heartbeatPayload: 'hrtbt',
  maxMissedHeartbeats: 1,

  closeGraceMs: 1_000,
  closeReasonMaxBytes: 123,

  validateTextUtf8: true,
  closeOnBackpressure: true,

  noDelay: true,
  keepAlive: true,
  keepAliveInitialDelay: 30_000,

  emitErrors: false,
  debug: false
});

const EMPTY_BUFFER = Buffer.alloc(0);
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });

const CONTROL_PAYLOAD_MAX = 125;

const UNSENDABLE_CLOSE_CODES = new Set([
  1005,
  1006,
  1015
]);

const RESERVED_CLOSE_CODES = new Set([
  1004
]);

const CLOSE = Object.freeze({
  NORMAL: 1000,
  GOING_AWAY: 1001,
  PROTOCOL_ERROR: 1002,
  UNSUPPORTED_DATA: 1003,
  NO_STATUS: 1005,
  ABNORMAL: 1006,
  INVALID_PAYLOAD: 1007,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
  INTERNAL_ERROR: 1011,
  TRY_AGAIN_LATER: 1013
});

let NEXT_CONNECTION_ID = 1;

export class WebSocketConnectionError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'WebSocketConnectionError';
    this.code = options.code || CONNECTION_ERROR.INTERNAL_ERROR;
    this.closeCode = options.closeCode || CLOSE.INTERNAL_ERROR;
    this.reason = options.reason || message;
    this.details = options.details || null;
    this.cause = options.cause;
  }
}

export class WebSocketConnection extends EventEmitter {
  static CONNECTING = WS_CONNECTION_STATE.CONNECTING;
  static OPEN = WS_CONNECTION_STATE.OPEN;
  static CLOSING = WS_CONNECTION_STATE.CLOSING;
  static CLOSED = WS_CONNECTION_STATE.CLOSED;

  /**
   * @param {import('node:net').Socket} socket
   * @param {Buffer} head
   * @param {string} extensions
   * @param {object} options
   */
  constructor(socket, head, extensions = '', options = {}) {
    super();

    this.id = options.id || `ws_${Date.now().toString(36)}_${(NEXT_CONNECTION_ID++).toString(36)}`;

    this.socket = socket;
    this.extensions = String(extensions || '');
    this.options = normalizeConnectionOptions(options);

    this.createdAt = Date.now();
    this.lastActivityAt = this.createdAt;
    this.lastReadAt = this.createdAt;
    this.lastWriteAt = this.createdAt;
    this.closedAt = 0;

    this.readyState = WS_CONNECTION_STATE.OPEN;
    this.isClosed = false;

    this._cleanupDone = false;
    this._closeEmitted = false;
    this._closeSent = false;
    this._closeReceived = false;
    this._closeCode = CLOSE.ABNORMAL;
    this._closeReason = 'Abnormal Closure';

    this._heartbeatInterval = null;
    this._closeTimer = null;
    this._alive = true;
    this._missedHeartbeats = 0;

    this._awaitingDrain = false;
    this._drainPromise = null;

    this._outQueue = [];
    this._outQueueBytes = 0;
    this._outProcessing = false;

    this._frameQueue = [];
    this._frameQueueBytes = 0;
    this._frameProcessing = false;
    this._frameScheduled = false;

    this._fragments = [];
    this._fragmentOpcode = null;
    this._fragmentTotalLen = 0;
    this._fragmentCompressed = false;

    this.stats = {
      framesIn: 0,
      framesOut: 0,
      messagesIn: 0,
      messagesOut: 0,

      bytesIn: 0,
      bytesOut: 0,
      appBytesIn: 0,
      appBytesOut: 0,

      compressedMessagesIn: 0,
      compressedMessagesOut: 0,
      compressionSkipped: 0,

      pingsIn: 0,
      pingsOut: 0,
      pongsIn: 0,
      pongsOut: 0,

      closeFramesIn: 0,
      closeFramesOut: 0,

      queuedOutboundMessages: 0,
      queuedInboundFrames: 0,
      droppedOutboundMessages: 0,
      droppedInboundFrames: 0,

      backpressureEvents: 0,
      drains: 0,
      errors: 0
    };

    const compressionNegotiated = hasPerMessageDeflate(this.extensions);
    const receiverMaxPayload = this.options.maxPayload;

    this.receiver = new FrameReceiver({
      maxPayload: receiverMaxPayload,
      maxBufferBytes: this.options.receiverBufferMaxBytes,
      requireMask: true,
      rejectMasked: false,
      allowRsv1: compressionNegotiated,
      maxFramesPerTick: this.options.receiverMaxFramesPerTick
    });

    this.isCompressed = compressionNegotiated;
    this.compressor = compressionNegotiated
      ? createPerMessageDeflate(this.extensions, {
          maxPayload: receiverMaxPayload,
          maxInputBytes: receiverMaxPayload,
          maxOutputBytes: receiverMaxPayload,
          threshold: this.options.compressThresholdBytes,
          ...(this.options.compression || this.options.perMessageDeflate || {})
        })
      : null;

    this._onSocketData = (chunk) => this._handleSocketData(chunk);
    this._onSocketEnd = () => this._handleSocketEnd();
    this._onSocketClose = () => this._handleSocketClose();
    this._onSocketError = (err) => this._handleSocketError(err);

    this._onReceiverFrame = (frame) => this._enqueueInboundFrame(frame);
    this._onReceiverError = (err) => this._handleReceiverError(err);
    this._onReceiverBackpressure = (info) => this.emit('backpressure', {
      direction: 'inbound',
      ...safeObject(info)
    });

    this._prepareSocket();
    this._attachListeners();

    if (head && head.length > 0) {
      this._handleSocketData(head);
    }

    this._startHeartbeat();

    this._metric('open');
  }

  get OPEN() {
    return this.readyState === WS_CONNECTION_STATE.OPEN;
  }

  get CLOSING() {
    return this.readyState === WS_CONNECTION_STATE.CLOSING;
  }

  get CLOSED() {
    return this.readyState === WS_CONNECTION_STATE.CLOSED;
  }

  get readyStateName() {
    return WS_CONNECTION_STATE_NAME[this.readyState] || 'UNKNOWN';
  }

  get bufferedAmount() {
    return (
      this._outQueueBytes +
      Number(this.socket?.writableLength || 0)
    );
  }

  get protocol() {
    return this.socket?.__rawnodeWsHandshake?.protocol || '';
  }

  get remoteAddress() {
    return this.socket?.remoteAddress || '';
  }

  pause() {
    try {
      this.socket?.pause?.();
    } catch {}

    return this;
  }

  resume() {
    try {
      this.socket?.resume?.();
    } catch {}

    return this;
  }

  /**
   * Send a complete application message.
   *
   * Returns boolean:
   * - true: accepted and no immediate backpressure
   * - false: accepted with backpressure OR rejected due closed/overflow
   *
   * @param {string|Buffer|ArrayBuffer|ArrayBufferView|object|number|boolean|null} data
   * @param {object} options
   * @returns {boolean}
   */
  send(data, options = {}) {
    if (this.readyState !== WS_CONNECTION_STATE.OPEN) return false;

    let normalized;

    try {
      normalized = normalizeSendData(data, options);
    } catch (err) {
      this._recordError(err);
      return false;
    }

    const compress = this._shouldCompress(normalized.payload, normalized.opcode, options);
    const item = {
      opcode: normalized.opcode,
      payload: normalized.payload,
      compress,
      forceCompress: options.compress === true,
      enqueuedAt: Date.now(),
      byteLength: normalized.payload.length
    };

    const mustQueue =
      compress ||
      this._outQueue.length > 0 ||
      this._outProcessing ||
      this._awaitingDrain;

    if (mustQueue) {
      return this._enqueueOutbound(item);
    }

    const ok = this._writeFrame(item.opcode, item.payload, false);

    this.stats.messagesOut++;
    this.stats.appBytesOut += item.payload.length;

    if (!ok) {
      void this._trackDrain();
    }

    return ok;
  }

  /**
   * Send JSON safely.
   *
   * @param {any} value
   * @param {object} options
   * @returns {boolean}
   */
  json(value, options = {}) {
    let payload;

    try {
      payload = JSON.stringify(value);
    } catch (err) {
      this._recordError(new WebSocketConnectionError('Unable to JSON encode WebSocket payload', {
        code: CONNECTION_ERROR.BAD_SEND_PAYLOAD,
        closeCode: CLOSE.INTERNAL_ERROR,
        cause: err
      }));

      return false;
    }

    return this.send(payload, options);
  }

  /**
   * Send a ping control frame.
   *
   * @param {string|Buffer} payload
   * @returns {boolean}
   */
  ping(payload = this.options.heartbeatPayload) {
    if (this.readyState !== WS_CONNECTION_STATE.OPEN) return false;

    const body = toBuffer(payload);

    if (body.length > CONTROL_PAYLOAD_MAX) {
      return false;
    }

    const ok = this._sendControlFrame(OPCODES.PING, body);

    this.stats.pingsOut++;
    this._metric('ping.out');

    return ok;
  }

  /**
   * Send a pong control frame.
   *
   * @param {string|Buffer} payload
   * @returns {boolean}
   */
  pong(payload = EMPTY_BUFFER) {
    if (
      this.readyState !== WS_CONNECTION_STATE.OPEN &&
      this.readyState !== WS_CONNECTION_STATE.CLOSING
    ) {
      return false;
    }

    const body = toBuffer(payload);

    if (body.length > CONTROL_PAYLOAD_MAX) {
      return false;
    }

    const ok = this._sendControlFrame(OPCODES.PONG, body);

    this.stats.pongsOut++;
    this._metric('pong.out');

    return ok;
  }

  /**
   * Low-level frame send.
   *
   * Compatibility helper for existing RawNode internals.
   * Application code should prefer send(), ping(), pong(), close().
   *
   * @param {number} opcode
   * @param {Buffer|string} payload
   * @param {boolean} compressed
   * @returns {boolean}
   */
  sendFrame(opcode, payload = EMPTY_BUFFER, compressed = false) {
    if (
      this.readyState !== WS_CONNECTION_STATE.OPEN &&
      !(this.readyState === WS_CONNECTION_STATE.CLOSING && opcode === OPCODES.CLOSE)
    ) {
      return false;
    }

    return this._writeFrame(opcode, toBuffer(payload), compressed === true);
  }

  /**
   * Start close handshake.
   *
   * @param {number} code
   * @param {string} reason
   * @returns {boolean}
   */
  close(code = CLOSE.NORMAL, reason = '') {
    if (
      this.readyState === WS_CONNECTION_STATE.CLOSING ||
      this.readyState === WS_CONNECTION_STATE.CLOSED
    ) {
      return false;
    }

    const closeCode = normalizeCloseCode(code, CLOSE.NORMAL);
    const closeReason = safeCloseReason(reason, this.options.closeReasonMaxBytes);

    this.readyState = WS_CONNECTION_STATE.CLOSING;
    this.isClosed = true;

    this._closeCode = closeCode;
    this._closeReason = closeReason;

    this._clearOutboundQueue();

    const ok = this._sendCloseFrame(closeCode, closeReason);
    this._endSocketAfterClose();

    return ok;
  }

  /**
   * Hard close.
   *
   * @param {string|Error} reason
   */
  terminate(reason = 'Terminated') {
    if (this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    const err = reason instanceof Error
      ? reason
      : new WebSocketConnectionError(String(reason || 'Terminated'), {
          code: CONNECTION_ERROR.SOCKET_ERROR,
          closeCode: CLOSE.ABNORMAL,
          reason: String(reason || 'Terminated')
        });

    this._safeDestroySocket();
    this.cleanup(err, CLOSE.ABNORMAL, 'Abnormal Closure');
  }

  /**
   * Idempotent cleanup.
   *
   * @param {Error|null} err
   * @param {number} code
   * @param {string} reason
   */
  cleanup(err = null, code = this._closeCode, reason = this._closeReason) {
    if (this._cleanupDone) return;

    this._cleanupDone = true;
    this.closedAt = Date.now();

    this.readyState = WS_CONNECTION_STATE.CLOSED;
    this.isClosed = true;

    clearInterval(this._heartbeatInterval);
    clearTimeout(this._closeTimer);

    this._heartbeatInterval = null;
    this._closeTimer = null;

    this._clearInboundQueue();
    this._clearOutboundQueue();

    this._fragments = [];
    this._fragmentOpcode = null;
    this._fragmentTotalLen = 0;
    this._fragmentCompressed = false;

    try {
      this.compressor?.destroy?.();
    } catch {}

    try {
      this.receiver?.removeListener?.('frame', this._onReceiverFrame);
      this.receiver?.removeListener?.('error', this._onReceiverError);
      this.receiver?.removeListener?.('backpressure', this._onReceiverBackpressure);
      this.receiver?.removeAllListeners?.();
      this.receiver?.close?.();
      this.receiver?.destroy?.();
    } catch {}

    this._detachSocketListeners();

    if (this.socket) {
      try {
        this.socket.on('error', noop);
      } catch {}

      if (!this.socket.destroyed) {
        try {
          this.socket.destroy();
        } catch {}
      }
    }

    if (err) {
      this._recordError(err, false);
    }

    this._emitClose(code || CLOSE.ABNORMAL, reason || 'Abnormal Closure');
    this._metric('close', 1, {
      code: String(code || CLOSE.ABNORMAL)
    });
  }

  /**
   * Return a production-safe diagnostics object.
   */
  snapshot() {
    return {
      id: this.id,
      state: this.readyStateName,
      isClosed: this.isClosed,

      createdAt: this.createdAt,
      closedAt: this.closedAt,
      uptimeMs: (this.closedAt || Date.now()) - this.createdAt,

      remoteAddress: this.remoteAddress,
      protocol: this.protocol,
      extensions: this.extensions,

      lastActivityAt: this.lastActivityAt,
      lastReadAt: this.lastReadAt,
      lastWriteAt: this.lastWriteAt,

      bufferedAmount: this.bufferedAmount,

      inboundQueue: {
        frames: this._frameQueue.length,
        bytes: this._frameQueueBytes
      },

      outboundQueue: {
        messages: this._outQueue.length,
        bytes: this._outQueueBytes,
        awaitingDrain: this._awaitingDrain,
        processing: this._outProcessing
      },

      fragmentation: {
        active: this._fragmentOpcode !== null,
        opcode: this._fragmentOpcode,
        bytes: this._fragmentTotalLen,
        compressed: this._fragmentCompressed
      },

      heartbeat: {
        alive: this._alive,
        missed: this._missedHeartbeats,
        intervalMs: this.options.heartbeatIntervalMs
      },

      compression: this.compressor && typeof this.compressor.snapshot === 'function'
        ? this.compressor.snapshot()
        : null,

      stats: { ...this.stats }
    };
  }

  // ---------------------------------------------------------------------------
  // Socket / receiver lifecycle
  // ---------------------------------------------------------------------------

  _prepareSocket() {
    try {
      if (this.options.noDelay !== false) {
        this.socket?.setNoDelay?.(true);
      }

      if (this.options.keepAlive !== false) {
        this.socket?.setKeepAlive?.(true, this.options.keepAliveInitialDelay);
      }
    } catch {}
  }

  _attachListeners() {
    this.socket.on('data', this._onSocketData);
    this.socket.on('end', this._onSocketEnd);
    this.socket.on('close', this._onSocketClose);
    this.socket.on('error', this._onSocketError);

    this.receiver.on('frame', this._onReceiverFrame);
    this.receiver.on('error', this._onReceiverError);
    this.receiver.on('backpressure', this._onReceiverBackpressure);
  }

  _detachSocketListeners() {
    if (!this.socket) return;

    try {
      this.socket.removeListener('data', this._onSocketData);
      this.socket.removeListener('end', this._onSocketEnd);
      this.socket.removeListener('close', this._onSocketClose);
      this.socket.removeListener('error', this._onSocketError);
    } catch {}
  }

  _handleSocketData(chunk) {
    if (this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk || EMPTY_BUFFER);

    this.lastActivityAt = Date.now();
    this.lastReadAt = this.lastActivityAt;
    this.stats.bytesIn += input.length;

    try {
      this.receiver.process(input);
    } catch (err) {
      this._protocolError('Receiver failed while processing frame data', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.PROTOCOL_ERROR,
        cause: err
      });
    }
  }

  _handleSocketEnd() {
    if (this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    if (this.readyState === WS_CONNECTION_STATE.CLOSING || this._closeReceived) {
      this.cleanup(null, this._closeCode || CLOSE.NORMAL, this._closeReason || '');
      return;
    }

    this.cleanup(null, CLOSE.ABNORMAL, 'Abnormal Closure');
  }

  _handleSocketClose() {
    if (this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    const code = this._closeReceived || this._closeSent
      ? (this._closeCode || CLOSE.NORMAL)
      : CLOSE.ABNORMAL;

    const reason = this._closeReceived || this._closeSent
      ? (this._closeReason || '')
      : 'Abnormal Closure';

    this.cleanup(null, code, reason);
  }

  _handleSocketError(err) {
    const wrapped = err instanceof WebSocketConnectionError
      ? err
      : new WebSocketConnectionError(err?.message || 'Socket error', {
          code: CONNECTION_ERROR.SOCKET_ERROR,
          closeCode: CLOSE.ABNORMAL,
          cause: err
        });

    this.cleanup(wrapped, CLOSE.ABNORMAL, 'Abnormal Closure');
  }

  _handleReceiverError(err) {
    const closeCode = Number.isInteger(err?.closeCode)
      ? err.closeCode
      : CLOSE.PROTOCOL_ERROR;

    const reason = typeof err?.reason === 'string' && err.reason
      ? err.reason
      : 'Protocol Error';

    this._protocolError(reason, {
      code: err?.code || CONNECTION_ERROR.PROTOCOL_ERROR,
      closeCode,
      cause: err
    });
  }

  // ---------------------------------------------------------------------------
  // Inbound frame processing
  // ---------------------------------------------------------------------------

  _enqueueInboundFrame(frame) {
    if (this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    const payload = frame?.payload;
    const bytes = Buffer.isBuffer(payload) ? payload.length : 0;

    if (
      this._frameQueue.length >= this.options.incomingFrameQueueMax ||
      this._frameQueueBytes + bytes > this.options.incomingFrameQueueMaxBytes
    ) {
      this.stats.droppedInboundFrames++;

      this._protocolError('Inbound frame queue overflow', {
        code: CONNECTION_ERROR.INBOUND_QUEUE_OVERFLOW,
        closeCode: CLOSE.MESSAGE_TOO_BIG,
        details: {
          queuedFrames: this._frameQueue.length,
          queuedBytes: this._frameQueueBytes
        }
      });

      return;
    }

    this._frameQueue.push(frame);
    this._frameQueueBytes += bytes;
    this.stats.queuedInboundFrames++;

    if (!this._frameScheduled) {
      this._frameScheduled = true;
      queueMicrotask(() => {
        this._frameScheduled = false;
        void this._processInboundFrames();
      });
    }
  }

  async _processInboundFrames() {
    if (this._frameProcessing) return;

    this._frameProcessing = true;

    try {
      while (
        this._frameQueue.length > 0 &&
        this.readyState !== WS_CONNECTION_STATE.CLOSED
      ) {
        const frame = this._frameQueue.shift();
        const bytes = Buffer.isBuffer(frame?.payload) ? frame.payload.length : 0;

        this._frameQueueBytes -= bytes;
        if (this._frameQueueBytes < 0) this._frameQueueBytes = 0;

        await this._handleFrame(frame);
      }
    } catch (err) {
      this._protocolError('Inbound frame handler failed', {
        code: CONNECTION_ERROR.INTERNAL_ERROR,
        closeCode: CLOSE.INTERNAL_ERROR,
        cause: err
      });
    } finally {
      this._frameProcessing = false;
    }
  }

  async _handleFrame(frame) {
    if (!frame || this.readyState === WS_CONNECTION_STATE.CLOSED) return;

    this.lastActivityAt = Date.now();

    const payload = Buffer.isBuffer(frame.payload) ? frame.payload : EMPTY_BUFFER;

    this.stats.framesIn++;
    this.stats.appBytesIn += payload.length;

    if (isControlOpcode(frame.opcode)) {
      this._handleControlFrame({
        ...frame,
        payload
      });

      return;
    }

    if (
      this.readyState !== WS_CONNECTION_STATE.OPEN &&
      this.readyState !== WS_CONNECTION_STATE.CLOSING
    ) {
      return;
    }

    if (!isDataOpcode(frame.opcode)) {
      this._protocolError('Invalid data opcode', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.PROTOCOL_ERROR,
        details: { opcode: frame.opcode }
      });

      return;
    }

    if (frame.opcode === OPCODES.CONTINUATION) {
      if (this._fragmentOpcode === null) {
        this._protocolError('Continuation frame without active fragmented message', {
          code: CONNECTION_ERROR.PROTOCOL_ERROR,
          closeCode: CLOSE.PROTOCOL_ERROR
        });

        return;
      }

      if (frame.rsv1) {
        this._protocolError('Continuation frame cannot set RSV1', {
          code: CONNECTION_ERROR.PROTOCOL_ERROR,
          closeCode: CLOSE.PROTOCOL_ERROR
        });

        return;
      }

      await this._bufferFragment(payload, frame.fin === true);
      return;
    }

    if (this._fragmentOpcode !== null) {
      this._protocolError('New data frame received during fragmented message', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.PROTOCOL_ERROR
      });

      return;
    }

    if (frame.rsv1 && !this.compressor) {
      this._protocolError('Compression not negotiated', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.PROTOCOL_ERROR
      });

      return;
    }

    if (frame.fin) {
      await this._emitMessage(frame.opcode, payload, frame.rsv1 === true);
      return;
    }

    this._fragmentOpcode = frame.opcode;
    this._fragmentCompressed = frame.rsv1 === true;
    await this._bufferFragment(payload, false);
  }

  async _bufferFragment(payload, isFinal) {
    const nextLength = this._fragmentTotalLen + payload.length;

    if (nextLength > this.options.maxMessageBytes) {
      this._protocolError('Message too large', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.MESSAGE_TOO_BIG,
        details: {
          bytes: nextLength,
          max: this.options.maxMessageBytes
        }
      });

      return;
    }

    this._fragments.push(payload);
    this._fragmentTotalLen = nextLength;

    if (!isFinal) return;

    const opcode = this._fragmentOpcode;
    const compressed = this._fragmentCompressed;
    const full = this._fragments.length === 1
      ? this._fragments[0]
      : Buffer.concat(this._fragments, this._fragmentTotalLen);

    this._fragments = [];
    this._fragmentOpcode = null;
    this._fragmentTotalLen = 0;
    this._fragmentCompressed = false;

    await this._emitMessage(opcode, full, compressed);
  }

  async _emitMessage(opcode, buffer, compressed) {
    let output = buffer;

    if (compressed) {
      if (!this.compressor) {
        this._protocolError('Compression not negotiated', {
          code: CONNECTION_ERROR.PROTOCOL_ERROR,
          closeCode: CLOSE.PROTOCOL_ERROR
        });

        return;
      }

      try {
        output = await this.compressor.decompress(buffer);
        this.stats.compressedMessagesIn++;
      } catch (err) {
        const closeCode = Number.isInteger(err?.closeCode)
          ? err.closeCode
          : CLOSE.INVALID_PAYLOAD;

        const reason = typeof err?.reason === 'string' && err.reason
          ? err.reason
          : 'Invalid Frame Payload Data';

        this._protocolError(reason, {
          code: CONNECTION_ERROR.COMPRESSION_ERROR,
          closeCode,
          cause: err
        });

        return;
      }
    }

    if (output.length > this.options.maxMessageBytes) {
      this._protocolError('Inflated message too large', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.MESSAGE_TOO_BIG,
        details: {
          bytes: output.length,
          max: this.options.maxMessageBytes
        }
      });

      return;
    }

    this.stats.messagesIn++;

    if (opcode === OPCODES.TEXT) {
      let text;

      try {
        text = this.options.validateTextUtf8
          ? decodeUtf8Strict(output)
          : output.toString('utf8');
      } catch (err) {
        this._protocolError('Invalid UTF-8 text payload', {
          code: CONNECTION_ERROR.INVALID_TEXT,
          closeCode: CLOSE.INVALID_PAYLOAD,
          cause: err
        });

        return;
      }

      this.emit('message', text, false);
      this.emit('text', text);
      return;
    }

    if (opcode === OPCODES.BINARY) {
      this.emit('message', output, true);
      this.emit('binary', output);
    }
  }

  _handleControlFrame(frame) {
    const payload = Buffer.isBuffer(frame.payload) ? frame.payload : EMPTY_BUFFER;

    if (payload.length > CONTROL_PAYLOAD_MAX) {
      this._protocolError('Control frame too large', {
        code: CONNECTION_ERROR.PROTOCOL_ERROR,
        closeCode: CLOSE.PROTOCOL_ERROR
      });

      return;
    }

    switch (frame.opcode) {
      case OPCODES.PING:
        this.stats.pingsIn++;
        this.emit('ping', payload);
        this.pong(payload);
        return;

      case OPCODES.PONG:
        this.stats.pongsIn++;
        this._alive = true;
        this._missedHeartbeats = 0;
        this.emit('pong', payload);
        return;

      case OPCODES.CLOSE:
        this._handleCloseFrame(payload);
        return;

      default:
        this._protocolError('Invalid control opcode', {
          code: CONNECTION_ERROR.PROTOCOL_ERROR,
          closeCode: CLOSE.PROTOCOL_ERROR,
          details: { opcode: frame.opcode }
        });
    }
  }

  _handleCloseFrame(payload) {
    this.stats.closeFramesIn++;
    this._closeReceived = true;

    const parsed = parseClosePayload(payload);

    if (!parsed.ok) {
      this._protocolError(parsed.reason, {
        code: CONNECTION_ERROR.INVALID_CLOSE_FRAME,
        closeCode: parsed.closeCode
      });

      return;
    }

    const code = parsed.code;
    const reason = parsed.reason;

    this._closeCode = code === CLOSE.NO_STATUS ? CLOSE.NORMAL : code;
    this._closeReason = reason;

    this.emit('closing', this._closeCode, this._closeReason);

    if (!this._closeSent) {
      this.readyState = WS_CONNECTION_STATE.CLOSING;
      this.isClosed = true;
      this._clearOutboundQueue();
      this._sendCloseFrame(this._closeCode, this._closeReason);
    }

    this._endSocketAfterClose();
  }

  // ---------------------------------------------------------------------------
  // Outbound queue / writes
  // ---------------------------------------------------------------------------

  _enqueueOutbound(item) {
    if (
      this._outQueue.length >= this.options.outgoingQueueMaxMessages ||
      this._outQueueBytes + item.byteLength > this.options.outgoingHighWaterMark
    ) {
      this.stats.droppedOutboundMessages++;
      this.stats.backpressureEvents++;

      this.emit('backpressure', {
        direction: 'outbound',
        queuedMessages: this._outQueue.length,
        queuedBytes: this._outQueueBytes,
        itemBytes: item.byteLength,
        highWaterMark: this.options.outgoingHighWaterMark
      });

      if (this.options.closeOnBackpressure) {
        this.close(CLOSE.TRY_AGAIN_LATER, 'Backpressure limit exceeded');
      }

      return false;
    }

    this._outQueue.push(item);
    this._outQueueBytes += item.byteLength;
    this.stats.queuedOutboundMessages++;

    this._scheduleOutboundProcessing();

    return this._outQueueBytes < this.options.outgoingHighWaterMark;
  }

  _scheduleOutboundProcessing() {
    if (this._outProcessing) return;

    queueMicrotask(() => {
      void this._processOutboundQueue();
    });
  }

  async _processOutboundQueue() {
    if (this._outProcessing) return;

    this._outProcessing = true;

    try {
      while (
        this._outQueue.length > 0 &&
        this.readyState === WS_CONNECTION_STATE.OPEN
      ) {
        const item = this._outQueue.shift();

        this._outQueueBytes -= item.byteLength;
        if (this._outQueueBytes < 0) this._outQueueBytes = 0;

        let payload = item.payload;
        let compressed = false;

        if (item.compress && this.compressor) {
          try {
            const result = await this.compressor.compress(payload, {
              force: item.forceCompress
            });

            payload = result?.buffer || payload;
            compressed = result?.compressed === true;

            if (compressed) {
              this.stats.compressedMessagesOut++;
            } else {
              this.stats.compressionSkipped++;
            }
          } catch (err) {
            this._recordError(new WebSocketConnectionError('Outgoing compression failed', {
              code: CONNECTION_ERROR.COMPRESSION_ERROR,
              closeCode: CLOSE.INTERNAL_ERROR,
              cause: err
            }));

            payload = item.payload;
            compressed = false;
          }
        }

        const ok = this._writeFrame(item.opcode, payload, compressed);

        this.stats.messagesOut++;
        this.stats.appBytesOut += item.payload.length;

        if (!ok) {
          await this._trackDrain();
        }
      }
    } finally {
      this._outProcessing = false;
    }
  }

  _writeFrame(opcode, payload = EMPTY_BUFFER, compressed = false) {
    if (!isSocketWritable(this.socket)) return false;

    const body = Buffer.isBuffer(payload) ? payload : toBuffer(payload);

    if (isControlOpcode(opcode)) {
      compressed = false;

      if (body.length > CONTROL_PAYLOAD_MAX) {
        this._protocolError('Control frame payload too large', {
          code: CONNECTION_ERROR.PROTOCOL_ERROR,
          closeCode: CLOSE.PROTOCOL_ERROR
        });

        return false;
      }
    }

    if (body.length > this.options.maxPayload && !isControlOpcode(opcode)) {
      this._recordError(new WebSocketConnectionError('Outgoing payload too large', {
        code: CONNECTION_ERROR.BAD_SEND_PAYLOAD,
        closeCode: CLOSE.MESSAGE_TOO_BIG,
        details: {
          bytes: body.length,
          max: this.options.maxPayload
        }
      }));

      return false;
    }

    const frame = createWebSocketFrame(opcode, body, {
      compressed,
      fin: true
    });

    let ok = true;

    try {
      this.socket.cork?.();

      ok = this.socket.write(frame.header) && ok;

      if (body.length > 0) {
        const chunkSize = this.options.writeChunkSize;

        if (body.length <= chunkSize) {
          ok = this.socket.write(body) && ok;
        } else {
          for (let offset = 0; offset < body.length; offset += chunkSize) {
            ok = this.socket.write(body.subarray(offset, offset + chunkSize)) && ok;
          }
        }
      }
    } catch (err) {
      this._recordError(new WebSocketConnectionError('Socket write failed', {
        code: CONNECTION_ERROR.WRITE_ERROR,
        closeCode: CLOSE.ABNORMAL,
        cause: err
      }));

      this.cleanup(err, CLOSE.ABNORMAL, 'Abnormal Closure');
      return false;
    } finally {
      try {
        this.socket.uncork?.();
      } catch {}
    }

    this.lastActivityAt = Date.now();
    this.lastWriteAt = this.lastActivityAt;

    this.stats.framesOut++;
    this.stats.bytesOut += frame.header.length + body.length;

    if (compressed) {
      this._metric('message.compressed.out');
    }

    if (!ok) {
      this.stats.backpressureEvents++;
    }

    return ok;
  }

  _sendControlFrame(opcode, payload = EMPTY_BUFFER) {
    if (
      this.readyState === WS_CONNECTION_STATE.CLOSED ||
      !isSocketWritable(this.socket)
    ) {
      return false;
    }

    const ok = this._writeFrame(opcode, payload, false);

    if (!ok) {
      void this._trackDrain();
    }

    return ok;
  }

  _sendCloseFrame(code, reason) {
    if (this._closeSent) return false;

    this._closeSent = true;
    this.stats.closeFramesOut++;

    const payload = createClosePayload(code, reason, this.options.closeReasonMaxBytes);
    const ok = this._sendControlFrame(OPCODES.CLOSE, payload);

    this._metric('close.frame.out', 1, {
      code: String(code)
    });

    return ok;
  }

  _trackDrain() {
    if (this._drainPromise) return this._drainPromise;

    this._awaitingDrain = true;

    this._drainPromise = new Promise((resolve) => {
      const done = () => {
        try {
          this.socket?.removeListener?.('drain', done);
          this.socket?.removeListener?.('close', done);
          this.socket?.removeListener?.('error', done);
        } catch {}

        this._awaitingDrain = false;
        this._drainPromise = null;

        this.stats.drains++;
        this.emit('drain');

        if (this._outQueue.length > 0) {
          this._scheduleOutboundProcessing();
        }

        resolve();
      };

      try {
        this.socket.once('drain', done);
        this.socket.once('close', done);
        this.socket.once('error', done);
      } catch {
        done();
      }
    });

    return this._drainPromise;
  }

  _clearOutboundQueue() {
    this._outQueue = [];
    this._outQueueBytes = 0;
  }

  _clearInboundQueue() {
    this._frameQueue = [];
    this._frameQueueBytes = 0;
  }

  // ---------------------------------------------------------------------------
  // Heartbeat / close lifecycle
  // ---------------------------------------------------------------------------

  _startHeartbeat() {
    const interval = this.options.heartbeatIntervalMs;

    if (!interval) return;

    this._heartbeatInterval = setInterval(() => {
      if (this.readyState !== WS_CONNECTION_STATE.OPEN) return;

      if (!this._alive) {
        this._missedHeartbeats++;

        if (this._missedHeartbeats > this.options.maxMissedHeartbeats) {
          const err = new WebSocketConnectionError('Heartbeat timeout', {
            code: CONNECTION_ERROR.HEARTBEAT_TIMEOUT,
            closeCode: CLOSE.ABNORMAL
          });

          this.terminate(err);
          return;
        }
      }

      this._alive = false;
      this.ping(this.options.heartbeatPayload);
    }, interval);

    try {
      this._heartbeatInterval.unref?.();
    } catch {}
  }

  _endSocketAfterClose() {
    clearTimeout(this._closeTimer);

    try {
      this.socket?.end?.();
    } catch {
      this._safeDestroySocket();
    }

    this._closeTimer = setTimeout(() => {
      if (this.readyState !== WS_CONNECTION_STATE.CLOSED) {
        this._safeDestroySocket();
        this.cleanup(null, this._closeCode || CLOSE.NORMAL, this._closeReason || '');
      }
    }, this.options.closeGraceMs);

    try {
      this._closeTimer.unref?.();
    } catch {}
  }

  _safeDestroySocket() {
    try {
      this.socket?.destroy?.();
    } catch {}
  }

  _protocolError(message, options = {}) {
    const err = new WebSocketConnectionError(message, {
      code: options.code || CONNECTION_ERROR.PROTOCOL_ERROR,
      closeCode: options.closeCode || CLOSE.PROTOCOL_ERROR,
      reason: message,
      details: options.details || null,
      cause: options.cause
    });

    this._recordError(err);

    if (this.readyState === WS_CONNECTION_STATE.OPEN) {
      this.close(err.closeCode, err.reason);
    } else if (this.readyState !== WS_CONNECTION_STATE.CLOSED) {
      this.cleanup(err, err.closeCode, err.reason);
    }
  }

  _recordError(err, emit = true) {
    this.stats.errors++;

    if (emit) {
      this._emitError(err);
    }

    this._metric('error', 1, {
      code: String(err?.code || CONNECTION_ERROR.INTERNAL_ERROR)
    });
  }

  _emitError(err) {
    try {
      this.options.onError?.(err, this);
    } catch {}

    try {
      if (this.options.logger && this.options.debug) {
        this.options.logger.error?.('[RawNode WS] connection error', {
          id: this.id,
          code: err?.code,
          message: err?.message
        });
      }
    } catch {}

    if (this.options.emitErrors !== true && this.listenerCount('error') === 0) {
      return;
    }

    try {
      this.emit('error', err);
    } catch {}
  }

  _emitClose(code, reason) {
    if (this._closeEmitted) return;

    this._closeEmitted = true;

    try {
      this.emit('close', code, reason);
    } catch {}
  }

  _metric(name, value = 1, tags = {}) {
    const metrics = this.options.metrics;

    if (!metrics) return;

    try {
      metrics.increment?.(`ws.connection.${name}`, value, {
        id: this.id,
        state: this.readyStateName,
        ...tags
      });
    } catch {}
  }

  _shouldCompress(payload, opcode, options = {}) {
    if (!this.compressor) return false;
    if (opcode !== OPCODES.TEXT && opcode !== OPCODES.BINARY) return false;
    if (!payload || payload.length === 0) return false;

    if (options.compress === false) return false;
    if (options.compress === true) return true;

    const threshold = toNonNegativeInt(
      options.compressThresholdBytes ?? options.threshold,
      this.options.compressThresholdBytes
    );

    return payload.length >= threshold;
  }
}

// -----------------------------------------------------------------------------
// Frame helpers
// -----------------------------------------------------------------------------

export function createWebSocketFrame(opcode, payload = EMPTY_BUFFER, options = {}) {
  const body = Buffer.isBuffer(payload) ? payload : toBuffer(payload);
  const length = body.length;

  const fin = options.fin !== false;
  const compressed = options.compressed === true;

  const byte0 =
    (fin ? 0x80 : 0) |
    (compressed ? 0x40 : 0) |
    (opcode & 0x0f);

  let header;

  if (length < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = byte0;
    header[1] = length;
  } else if (length <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = byte0;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = byte0;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }

  return {
    header,
    payload: body,
    length: header.length + body.length
  };
}

export function isValidCloseCode(code) {
  if (!Number.isInteger(code)) return false;
  if (code < 1000 || code > 4999) return false;
  if (UNSENDABLE_CLOSE_CODES.has(code)) return false;
  if (RESERVED_CLOSE_CODES.has(code)) return false;

  // 1016-2999 are reserved / unregistered for app payload use.
  if (code >= 1016 && code <= 2999) return false;

  return true;
}

// -----------------------------------------------------------------------------
// Normalization helpers
// -----------------------------------------------------------------------------

function normalizeConnectionOptions(options = {}) {
  const raw = options && typeof options === 'object'
    ? options
    : Object.create(null);

  const maxPayload = toPositiveInt(raw.maxPayload, DEFAULT_CONNECTION_OPTIONS.maxPayload);

  const heartbeatDisabled = raw.heartbeat === false || raw.heartbeatIntervalMs === false;

  return {
    ...raw,

    maxPayload,
    maxMessageBytes: toPositiveInt(
      raw.maxMessageBytes ?? raw.messageMaxBytes ?? maxPayload,
      maxPayload
    ),

    receiverBufferMaxBytes: toPositiveInt(
      raw.receiverBufferMaxBytes,
      Math.max(DEFAULT_CONNECTION_OPTIONS.receiverBufferMaxBytes, maxPayload + 16 * 1024)
    ),

    receiverMaxFramesPerTick: toPositiveInt(
      raw.receiverMaxFramesPerTick,
      DEFAULT_CONNECTION_OPTIONS.receiverMaxFramesPerTick
    ),

    incomingFrameQueueMax: toPositiveInt(
      raw.incomingFrameQueueMax,
      DEFAULT_CONNECTION_OPTIONS.incomingFrameQueueMax
    ),

    incomingFrameQueueMaxBytes: toPositiveInt(
      raw.incomingFrameQueueMaxBytes,
      DEFAULT_CONNECTION_OPTIONS.incomingFrameQueueMaxBytes
    ),

    outgoingHighWaterMark: toPositiveInt(
      raw.outgoingHighWaterMark ?? raw.outQueueMaxBytes,
      DEFAULT_CONNECTION_OPTIONS.outgoingHighWaterMark
    ),

    outgoingQueueMaxMessages: toPositiveInt(
      raw.outgoingQueueMaxMessages,
      DEFAULT_CONNECTION_OPTIONS.outgoingQueueMaxMessages
    ),

    writeChunkSize: toPositiveInt(
      raw.writeChunkSize,
      DEFAULT_CONNECTION_OPTIONS.writeChunkSize
    ),

    compressThresholdBytes: toNonNegativeInt(
      raw.compressThresholdBytes ?? raw.compression?.threshold,
      DEFAULT_CONNECTION_OPTIONS.compressThresholdBytes
    ),

    heartbeatIntervalMs: heartbeatDisabled
      ? 0
      : toNonNegativeInt(raw.heartbeatIntervalMs, DEFAULT_CONNECTION_OPTIONS.heartbeatIntervalMs),

    heartbeatPayload: toBuffer(raw.heartbeatPayload ?? DEFAULT_CONNECTION_OPTIONS.heartbeatPayload),

    maxMissedHeartbeats: toPositiveInt(
      raw.maxMissedHeartbeats,
      DEFAULT_CONNECTION_OPTIONS.maxMissedHeartbeats
    ),

    closeGraceMs: toNonNegativeInt(
      raw.closeGraceMs,
      DEFAULT_CONNECTION_OPTIONS.closeGraceMs
    ),

    closeReasonMaxBytes: Math.min(
      CONTROL_PAYLOAD_MAX - 2,
      toPositiveInt(raw.closeReasonMaxBytes, DEFAULT_CONNECTION_OPTIONS.closeReasonMaxBytes)
    ),

    validateTextUtf8: raw.validateTextUtf8 !== false,
    closeOnBackpressure: raw.closeOnBackpressure !== false,

    noDelay: raw.noDelay !== false,
    keepAlive: raw.keepAlive !== false,
    keepAliveInitialDelay: toNonNegativeInt(
      raw.keepAliveInitialDelay,
      DEFAULT_CONNECTION_OPTIONS.keepAliveInitialDelay
    ),

    emitErrors: raw.emitErrors === true,
    debug: raw.debug === true
  };
}

function normalizeSendData(data, options = {}) {
  if (options.opcode === OPCODES.TEXT || options.opcode === OPCODES.BINARY) {
    return {
      opcode: options.opcode,
      payload: toBuffer(data)
    };
  }

  if (Buffer.isBuffer(data)) {
    return {
      opcode: options.binary === false ? OPCODES.TEXT : OPCODES.BINARY,
      payload: data
    };
  }

  if (isArrayBufferLike(data) || ArrayBuffer.isView(data)) {
    return {
      opcode: options.binary === false ? OPCODES.TEXT : OPCODES.BINARY,
      payload: toBuffer(data)
    };
  }

  if (typeof data === 'string') {
    return {
      opcode: OPCODES.TEXT,
      payload: Buffer.from(data, 'utf8')
    };
  }

  if (data == null) {
    return {
      opcode: OPCODES.TEXT,
      payload: EMPTY_BUFFER
    };
  }

  if (typeof data === 'object') {
    if (options.json === false) {
      return {
        opcode: OPCODES.TEXT,
        payload: Buffer.from(String(data), 'utf8')
      };
    }

    return {
      opcode: OPCODES.TEXT,
      payload: Buffer.from(JSON.stringify(data), 'utf8')
    };
  }

  return {
    opcode: OPCODES.TEXT,
    payload: Buffer.from(String(data), 'utf8')
  };
}

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;

  if (value == null) return EMPTY_BUFFER;

  if (typeof value === 'string') {
    return Buffer.from(value, 'utf8');
  }

  if (isArrayBufferLike(value)) {
    return Buffer.from(value);
  }

  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }

  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return Buffer.from(String(value), 'utf8');
  }

  return Buffer.from(String(value), 'utf8');
}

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

function hasPerMessageDeflate(extensions) {
  return typeof extensions === 'string' && extensions.includes('permessage-deflate');
}

function isSocketWritable(socket) {
  return !!(
    socket &&
    socket.destroyed !== true &&
    socket.writable !== false
  );
}

function isArrayBufferLike(value) {
  return value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer);
}

function isControlOpcode(opcode) {
  return opcode === OPCODES.CLOSE ||
    opcode === OPCODES.PING ||
    opcode === OPCODES.PONG;
}

function isDataOpcode(opcode) {
  return opcode === OPCODES.TEXT ||
    opcode === OPCODES.BINARY ||
    opcode === OPCODES.CONTINUATION;
}

function decodeUtf8Strict(buffer) {
  return TEXT_DECODER.decode(buffer);
}

function normalizeCloseCode(code, fallback) {
  const n = Number(code);
  if (!Number.isInteger(n)) return fallback;
  return isValidCloseCode(n) ? n : fallback;
}

function safeCloseReason(reason, maxBytes) {
  const raw = String(reason || '').replace(/[\r\n]/g, ' ').trim();

  if (!raw) return '';
  if (Buffer.byteLength(raw) <= maxBytes) return raw;

  let out = '';

  for (const ch of raw) {
    const next = out + ch;
    if (Buffer.byteLength(next) > maxBytes) break;
    out = next;
  }

  return out;
}

function createClosePayload(code, reason, maxReasonBytes) {
  const closeCode = normalizeCloseCode(code, CLOSE.NORMAL);
  const closeReason = safeCloseReason(reason, maxReasonBytes);

  const codeBuffer = Buffer.allocUnsafe(2);
  codeBuffer.writeUInt16BE(closeCode, 0);

  if (!closeReason) return codeBuffer;

  return Buffer.concat([
    codeBuffer,
    Buffer.from(closeReason, 'utf8')
  ]);
}

function parseClosePayload(payload) {
  if (!payload || payload.length === 0) {
    return {
      ok: true,
      code: CLOSE.NO_STATUS,
      reason: ''
    };
  }

  if (payload.length === 1) {
    return {
      ok: false,
      closeCode: CLOSE.PROTOCOL_ERROR,
      reason: 'Invalid close frame payload'
    };
  }

  const code = payload.readUInt16BE(0);

  if (!isValidCloseCode(code)) {
    return {
      ok: false,
      closeCode: CLOSE.PROTOCOL_ERROR,
      reason: 'Invalid close code'
    };
  }

  const reasonBuffer = payload.subarray(2);
  let reason = '';

  if (reasonBuffer.length > 0) {
    try {
      reason = decodeUtf8Strict(reasonBuffer);
    } catch {
      return {
        ok: false,
        closeCode: CLOSE.INVALID_PAYLOAD,
        reason: 'Invalid close reason encoding'
      };
    }
  }

  return {
    ok: true,
    code,
    reason
  };
}

function safeObject(value) {
  return value && typeof value === 'object'
    ? value
    : Object.create(null);
}

function noop() {}
