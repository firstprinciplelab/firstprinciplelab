'use strict';

// src/ws/skins/events/socket.js


import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';

import {
  ACK_EVENT,
  PACKET_KIND,
  decode,
  pack,
  packAck,
  packetSummary
} from './protocol.js';

const DEFAULT_ACK_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_PACKET_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_BUFFER_MESSAGES = 4096;
const DEFAULT_MAX_PAUSED_BUFFER = 128;
const DEFAULT_MAX_PAUSED_BYTES = 1024 * 1024;
const DEFAULT_MAX_EVENT_NAME_BYTES = 256;
const DEFAULT_MAX_ACK_CALLBACKS = 10_000;

const CLOSED_READY_STATES = new Set(['CLOSED', 'CLOSING', 'closed', 'closing']);

function now() {
  return Date.now();
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && (value.constructor === Object || Object.getPrototypeOf(value) === null);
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

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

function safeStringify(value) {
  try {
    const out = JSON.stringify(value);
    return typeof out === 'string' ? out : String(value);
  } catch {
    return null;
  }
}

function toArray(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return Array.from(value);
  return [value];
}

function normalizeRoom(room) {
  const value = String(room ?? '').trim();
  if (!value) throw new Error('[EventSocket] room name is required');
  return value;
}

function normalizeEventName(event) {
  if (typeof event !== 'string') return null;
  const value = event.trim();
  return value || null;
}

function createErrorPayload(code, message, details = null) {
  return {
    ok: false,
    code,
    message,
    details,
    at: now()
  };
}

function compactError(error) {
  if (!error) return null;

  return {
    name: error.name || 'Error',
    message: error.message || String(error),
    code: error.code || null,
    status: error.status || error.statusCode || null
  };
}

function maybeUnref(timer) {
  try {
    timer?.unref?.();
  } catch {
    // ignore
  }
}

function socketId(socket) {
  if (!socket) return null;
  return socket.id ?? socket.sid ?? null;
}

/**
 * EventSocket
 * ---------------------------------------------------------------------------
 * Socket.IO-like event facade over RawNode's primitive WebSocketConnection.
 *
 * Wire protocol remains:
 *   [event, data, ackId?]
 *
 * Backward-compatible public surface:
 * - socket.on(event, fn)
 * - socket.emit(event, data, ack?)
 * - socket.systemEmit(event, data, ack?)
 * - socket.join(room)
 * - socket.leave(room)
 * - socket.leaveAll()
 * - socket.to(room).emit(event, data)
 * - socket.rawSend(message)
 *
 * Enterprise upgrades:
 * - ACK deadlines + emitWithAck()
 * - timeout(ms).emit(...) operator
 * - volatile.emit(...) operator
 * - safer backpressure semantics
 * - no duplicate resend when core write returns false
 * - protocol hardening and packet limits
 * - pause buffer byte limits
 * - socket-level inbound middleware
 * - onAny/offAny listener surface
 * - lifecycle, ACK, backpressure, and packet metrics
 * - safe error handling; no unhandled EventEmitter 'error' crashes
 */
export class EventSocket extends EventEmitter {
  constructor(conn, rooms, options = {}) {
    super();

    this.conn = conn;
    this.rooms = rooms;

    this.id = options.id || randomUUID();
    this.sid = this.id;

    this.options = {
      observable: options.observable !== false,

      ackTimeoutMs: toPositiveInt(options.ackTimeoutMs, DEFAULT_ACK_TIMEOUT_MS),
      maxAckCallbacks: toPositiveInt(options.maxAckCallbacks, DEFAULT_MAX_ACK_CALLBACKS),

      maxPacketBytes: toPositiveInt(options.maxPacketBytes, DEFAULT_MAX_PACKET_BYTES),
      maxOutboundPacketBytes: toPositiveInt(options.maxOutboundPacketBytes, DEFAULT_MAX_PACKET_BYTES),
      maxEventNameBytes: toPositiveInt(options.maxEventNameBytes, DEFAULT_MAX_EVENT_NAME_BYTES),

      maxPausedBuffer: toPositiveInt(options.maxPausedBuffer, DEFAULT_MAX_PAUSED_BUFFER),
      maxPausedBytes: toPositiveInt(options.maxPausedBytes, DEFAULT_MAX_PAUSED_BYTES),

      maxBufferBytes: toPositiveInt(options.maxBufferBytes, DEFAULT_MAX_BUFFER_BYTES),
      maxBufferMessages: toPositiveInt(options.maxBufferMessages, DEFAULT_MAX_BUFFER_MESSAGES),

      /**
       * 0 means disabled. Enable for hostile public endpoints:
       *   maxInboundPerWindow: 1000,
       *   inboundWindowMs: 1000
       */
      maxInboundPerWindow: toNonNegativeInt(options.maxInboundPerWindow, 0),
      inboundWindowMs: toPositiveInt(options.inboundWindowMs, 1000),

      closeOnProtocolError: options.closeOnProtocolError === true,
      closeOnBackpressureOverflow: options.closeOnBackpressureOverflow !== false,

      /**
       * If true, socket will ACK { ok:false, code:'NO_LISTENER' } when an inbound
       * event requested an ACK but no application listener handled it.
       */
      ackNoListener: options.ackNoListener === true,

      /**
       * If true, Buffer messages are parsed as JSON packets.
       * Default false: binary frames emit "binary".
       */
      binaryAsPacket: options.binaryAsPacket === true,

      compress: options.compress,

      ...options
    };

    // Userland mutable bag. RealtimeIO may overwrite this after construction.
    this.data = isPlainObject(options.data) ? options.data : {};

    // Reserved event plumbing (RealtimeIO + plugins)
    this._reservedInbound = options.reservedInbound || new Set();
    this._reservedOutbound = options.reservedOutbound || new Set();
    this._onReserved = typeof options.onReserved === 'function' ? options.onReserved : null;
    this._allowReservedOutbound = options.allowReservedOutbound === true;


        // Shared protocol codec options.
    // EventSocket still owns direction/context decisions, while protocol.js
    // owns tuple encoding, ACK encoding, packet validation, and decoding.
    this._protocolOptions = {
      ...(options.protocolOptions || {}),

      allowReservedEvents: true,
      allowLegacyAckSecond: options.allowLegacyAckSecond !== false,

      maxPacketBytes: this.options.maxPacketBytes,
      maxEventNameBytes: this.options.maxEventNameBytes,

      reservedEvents: Array.from(new Set([
        ACK_EVENT,
        ...toArray(options.protocolOptions?.reservedEvents),
        ...toArray(this._reservedInbound),
        ...toArray(this._reservedOutbound)
      ]))
    };

    // Middleware pause buffering
    this._paused = options.paused === true;
    this._pausedQueue = [];
    this._pausedBytes = 0;

    // Outbound backpressure buffer
    this._buffer = [];
    this._bufferBytes = 0;
    this._blocked = false;

    // ACK system
    this._ackCounter = 1;
    this._ackCallbacks = new Map();

    // Local room tracking. RoomManager remains authoritative.
    this._joinedRooms = new Set();

    // Socket-level inbound packet middleware.
    this._inboundMiddleware = [];
    this._inboundChain = Promise.resolve();

    // Any-event listeners.
    this._anyListeners = new Set();

    // Lifecycle
    this._createdAt = now();
    this._lastSeenAt = this._createdAt;
    this._lastSentAt = 0;
    this._closing = false;
    this._closed = false;

    this._rate = {
      start: this._createdAt,
      count: 0
    };

    this.stats = {
      inboundPackets: 0,
      inboundBytes: 0,
      outboundPackets: 0,
      outboundBytes: 0,

      binaryPackets: 0,

      ackCreated: 0,
      ackSent: 0,
      ackReceived: 0,
      ackTimeouts: 0,
      ackUnknown: 0,

      bufferedMessages: 0,
      bufferedBytes: 0,
      backpressure: 0,
      backpressureOverflows: 0,

      pausedBuffered: 0,
      pausedDropped: 0,

      dropped: 0,
      parseErrors: 0,
      protocolErrors: 0,
      reservedInbound: 0,
      reservedOutboundBlocked: 0,

      middlewareDenied: 0,
      middlewareErrors: 0,

      errors: 0,
      disconnects: 0
    };

    this.setMaxListeners(
      Number.isFinite(options.maxListeners)
        ? options.maxListeners
        : 0
    );

    this._bindConnection();
  }

  // ---------------------------------------------------------------------------
  // Compatibility aliases
  // ---------------------------------------------------------------------------

  get ackCallbacks() {
    return this._ackCallbacks;
  }

  get ackCounter() {
    return this._ackCounter;
  }

  set ackCounter(value) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) this._ackCounter = Math.trunc(n);
  }

  get sendBuffer() {
    return this._buffer;
  }

  get isDraining() {
    return this._blocked;
  }

  get readyState() {
    if (this._closed || this.conn?.isClosed === true) return 'CLOSED';
    if (this._closing) return 'CLOSING';

    const rawState = this.conn?.readyState || this.conn?.socket?.readyState;
    if (rawState && CLOSED_READY_STATES.has(rawState)) return 'CLOSED';

    if (this.conn?.socket?.destroyed === true) return 'CLOSED';

    return 'OPEN';
  }

  get connected() {
    return this.readyState === 'OPEN';
  }

  get writable() {
    return this._isWritable();
  }

  get paused() {
    return this._paused;
  }

  get bufferedAmount() {
    return this._bufferBytes;
  }

  get bufferedMessages() {
    return this._buffer.length;
  }

  get joinedRooms() {
    return Array.from(this._joinedRooms);
  }

  get uptimeMs() {
    return now() - this._createdAt;
  }

  /**
   * Socket.IO-style volatile operator.
   * Drops the packet instead of buffering when the connection is congested.
   */
  get volatile() {
    return this._operator({ volatile: true });
  }

  /**
   * Socket.IO-like broadcast convenience.
   */
  get broadcast() {
    return {
      to: (room) => this.to(room)
    };
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  _bindConnection() {
    if (!this.conn || typeof this.conn.on !== 'function') {
      throw new Error('[EventSocket] core WebSocketConnection is required');
    }

    this._onMessage = (payload, isBinary = false) => this._handleMessage(payload, isBinary);
    this._onClose = (code, reason) => this._handleClose(code, reason);
    this._onError = (error) => this._emitError(error);
    this._onDrain = () => {
      this._blocked = false;
      this.flushBuffer();
      this._emitMeta('socket:drain', {
        id: this.id,
        bufferBytes: this._bufferBytes,
        bufferedMessages: this._buffer.length,
        at: now()
      });
    };

    this.conn.on('message', this._onMessage);
    this.conn.on('close', this._onClose);
    this.conn.on('error', this._onError);
    this.conn.on('drain', this._onDrain);
  }

  disconnect(code = 1000, reason = '') {
    if (this._closed) return this;

    this._closing = true;

    try {
      if (typeof this.conn?.close === 'function') {
        this.conn.close(code, reason);
      } else if (typeof this.conn?.terminate === 'function') {
        this.conn.terminate();
      }
    } catch (error) {
      this._emitError(error);
    }

    /**
     * WebSocketConnection.close() may clean itself up without emitting "close"
     * because it has already marked itself closed. We finalize here as well.
     */
    this._handleClose(code, reason);

    return this;
  }

  close(code = 1000, reason = '') {
    return this.disconnect(code, reason);
  }

  terminate(reason = 'terminate') {
    if (this._closed) return this;

    this._closing = true;

    try {
      if (typeof this.conn?.terminate === 'function') {
        this.conn.terminate();
      } else if (this.conn?.socket && typeof this.conn.socket.destroy === 'function') {
        this.conn.socket.destroy();
      }
    } catch (error) {
      this._emitError(error);
    }

    this._handleClose(1006, reason);

    return this;
  }

  _handleClose(code = 1000, reason = '') {
    if (this._closed) return;

    this._closed = true;
    this._closing = false;
    this.stats.disconnects++;

    try {
      this.leaveAll();
    } catch (error) {
      this._emitError(error);
    }

    this._rejectAllAcks(new Error(`Socket disconnected: ${reason || code}`));

    this._pausedQueue.length = 0;
    this._pausedBytes = 0;

    this._buffer.length = 0;
    this._bufferBytes = 0;
    this._blocked = false;

    this._emitMeta('socket:disconnect', {
      id: this.id,
      code,
      reason,
      at: now()
    });

    try {
      super.emit('disconnect', code, reason);
    } catch (error) {
      this._emitError(error);
    }
  }

  // ---------------------------------------------------------------------------
  // Room API
  // ---------------------------------------------------------------------------

  join(room) {
    for (const value of toArray(room)) {
      const name = normalizeRoom(value);

      this.rooms.join(name, this);
      this._joinedRooms.add(name);

      this._emitMeta('socket:join', {
        id: this.id,
        room: name,
        at: now()
      });
    }

    return this;
  }

  leave(room) {
    for (const value of toArray(room)) {
      const name = normalizeRoom(value);

      this.rooms.leave(name, this);
      this._joinedRooms.delete(name);

      this._emitMeta('socket:leave', {
        id: this.id,
        room: name,
        at: now()
      });
    }

    return this;
  }

  leaveAll() {
    const rooms = Array.from(this._joinedRooms);

    try {
      this.rooms.leaveAll(this);
    } finally {
      this._joinedRooms.clear();
    }

    if (rooms.length > 0) {
      this._emitMeta('socket:leave-all', {
        id: this.id,
        rooms,
        at: now()
      });
    }

    return this;
  }

  in(room) {
    return this.to(room);
  }



    to(room) {
    const socket = this;
    const rooms = toArray(room).map((value) => normalizeRoom(value));

    return {
      emit(event, data) {
        // Userland room emit must obey reserved-event protection.
        // _packPacket() now delegates encoding to protocol.pack().
        const packet = socket._packPacket(event, data, null);

        if (!packet) return false;

        let ok = true;

        for (const roomName of rooms) {
          try {
            const result = socket.rooms.broadcast(roomName, packet, socket);
            if (result === false) ok = false;
          } catch (error) {
            ok = false;
            socket._emitError(error);
          }
        }

        return ok;
      },

      systemEmit(event, data) {
        // Framework/plugin room emit may use reserved protocol events.
        const packet = socket._packPacket(event, data, null, {
          allowReserved: true
        });

        if (!packet) return false;

        let ok = true;

        for (const roomName of rooms) {
          try {
            const result = socket.rooms.broadcast(roomName, packet, socket);
            if (result === false) ok = false;
          } catch (error) {
            ok = false;
            socket._emitError(error);
          }
        }

        return ok;
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Middleware / listener helpers
  // ---------------------------------------------------------------------------

  /**
   * Socket-level inbound packet middleware.
   *
   * Signature:
   *   socket.use(async ({ socket, event, data, ack, raw }) => true | false | void)
   *
   * Returning false drops the inbound packet.
   */
  use(fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('[EventSocket.use] middleware must be a function');
    }

    this._inboundMiddleware.push(fn);
    return this;
  }

  onAny(fn) {
    if (typeof fn === 'function') this._anyListeners.add(fn);
    return this;
  }

  offAny(fn) {
    this._anyListeners.delete(fn);
    return this;
  }

  removeAllAnyListeners() {
    this._anyListeners.clear();
    return this;
  }

  emitLocal(event, ...args) {
    return this._emitUserEvent(event, args);
  }

  // ---------------------------------------------------------------------------
  // Outbound API
  // ---------------------------------------------------------------------------

  /**
   * Raw send used by RoomManager broadcast path.
   */
  rawSend(message, options = {}) {
    const result = this._rawSendInternal(message, options);
    return result.accepted && result.flushed;
  }

  /**
   * Alias for raw WebSocket-style send.
   */
  send(message, options = {}) {
    return this.rawSend(message, options);
  }

  /**
   * Server -> client event emit.
   */
  emit(event, data, callback) {
    if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
      this.stats.reservedOutboundBlocked++;
      throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
    }

    return this._wireEmit(event, data, callback);
  }

  /**
   * Server/framework/plugin -> client event emit.
   * May emit reserved events.
   */
  systemEmit(event, data, callback) {
    return this._wireEmit(event, data, callback, {
      allowReserved: true
    });
  }

  /**
   * Promise-based ACK helper.
   *
   * Usage:
   *   const result = await socket.emitWithAck('ping', { t: Date.now() });
   */
  emitWithAck(event, data, options = {}) {
    const timeoutMs = toPositiveInt(options.timeoutMs ?? options.timeout, this.options.ackTimeoutMs);

    return new Promise((resolve, reject) => {
      const ok = this._wireEmit(
        event,
        data,
        (payload) => resolve(payload),
        {
          ackTimeoutMs: timeoutMs,
          ackReject: reject,
          allowReserved: options.allowReserved === true,
          volatile: options.volatile === true,
          compress: options.compress
        }
      );

      if (!ok && this.readyState !== 'OPEN') {
        reject(new Error('Socket is not open'));
      }
    });
  }

  timeout(ms) {
    return this._operator({
      ackTimeoutMs: toPositiveInt(ms, this.options.ackTimeoutMs)
    });
  }

  compress(enabled = true) {
    return this._operator({
      compress: enabled
    });
  }

  _operator(meta = {}) {
    const socket = this;

    return {
      emit(event, data, callback) {
        return socket._wireEmit(event, data, callback, meta);
      },

      systemEmit(event, data, callback) {
        return socket._wireEmit(event, data, callback, {
          ...meta,
          allowReserved: true
        });
      },

      emitWithAck(event, data, options = {}) {
        return socket.emitWithAck(event, data, {
          ...options,
          timeoutMs: meta.ackTimeoutMs ?? options.timeoutMs,
          volatile: meta.volatile === true || options.volatile === true,
          compress: meta.compress ?? options.compress,
          allowReserved: meta.allowReserved === true || options.allowReserved === true
        });
      },

      rawSend(message, options = {}) {
        return socket.rawSend(message, {
          ...options,
          volatile: meta.volatile === true || options.volatile === true,
          compress: meta.compress ?? options.compress
        });
      }
    };
  }

  _wireEmit(event, data, callback, meta = {}) {
    const name = this._validateOutboundEvent(event, meta);
    if (!name) return false;

    let ackId = null;

    if (typeof callback === 'function') {
      ackId = this._nextAckId();

      const registered = this._registerAck(ackId, {
        event: name,
        callback,
        timeoutMs: meta.ackTimeoutMs,
        reject: meta.ackReject
      });

      if (!registered) return false;
    }

    const packet = this._packPacket(name, data, ackId, meta);

    if (!packet) {
      if (ackId !== null) this._clearAck(ackId);
      return false;
    }

    const result = this._rawSendInternal(packet, {
      volatile: meta.volatile === true,
      compress: meta.compress ?? this.options.compress,
      system: meta.allowReserved === true
    });

    if (!result.accepted && ackId !== null) {
      this._clearAck(ackId);

      if (typeof meta.ackReject === 'function') {
        meta.ackReject(new Error(result.reason || 'Failed to send packet'));
      }
    }

    return result.accepted && result.flushed;
  }



    _packPacket(event, data, ackId = null, meta = {}) {
    const name = normalizeEventName(event);

    if (!name) {
      this._protocolError('BAD_EVENT_NAME', 'event name must be a non-empty string');
      return null;
    }

    if (!meta.allowReserved && this._reservedOutbound.has(name) && !this._allowReservedOutbound) {
      this.stats.reservedOutboundBlocked++;
      this._protocolError('RESERVED_EVENT', `event "${name}" is reserved`);
      return null;
    }

    try {
      return pack(name, data, ackId, {
        ...this._protocolOptions,

        allowReservedEvents: meta.allowReserved === true || this._allowReservedOutbound === true,
        maxPacketBytes: this.options.maxOutboundPacketBytes,
        maxEventNameBytes: this.options.maxEventNameBytes
      });
    } catch (error) {
      this._protocolError(
        error?.code || 'PACKET_ENCODE_FAILED',
        error?.message || `failed to encode event "${name}"`,
        {
          event: name,
          ackId,
          error: compactError(error)
        }
      );

      return null;
    }
  }

  _rawSendInternal(message, options = {}) {
    if (this.readyState !== 'OPEN') {
      this.stats.dropped++;
      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'socket_not_open'
      };
    }

    const payload = this._normalizeRawMessage(message);

    if (payload === null) {
      this.stats.dropped++;
      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'raw_encode_failed'
      };
    }

    const bytes = byteLength(payload);

    if (bytes > this.options.maxOutboundPacketBytes) {
      this.stats.dropped++;
      this._protocolError(
        'RAW_PACKET_TOO_LARGE',
        `raw payload exceeds ${this.options.maxOutboundPacketBytes} bytes`,
        { bytes }
      );

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'raw_packet_too_large'
      };
    }

    if (options.volatile === true && (this._blocked || this._buffer.length > 0)) {
      this.stats.dropped++;
      this._emitMeta('socket:volatile-drop', {
        id: this.id,
        bytes,
        bufferBytes: this._bufferBytes,
        bufferedMessages: this._buffer.length,
        at: now()
      });

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'volatile_drop'
      };
    }

    if (this._blocked || this._buffer.length > 0) {
      return this._enqueue(payload, bytes, options);
    }

    return this._writeNow(payload, bytes, options);
  }

  _normalizeRawMessage(message) {
    if (typeof message === 'string' || Buffer.isBuffer(message)) return message;

    const encoded = safeStringify(message);
    if (encoded === null) return null;

    return encoded;
  }

  _enqueue(message, bytes = byteLength(message), options = {}) {
    if (options.volatile === true) {
      this.stats.dropped++;

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'volatile_drop'
      };
    }

    const nextBytes = this._bufferBytes + bytes;
    const nextMessages = this._buffer.length + 1;

    if (
      nextBytes > this.options.maxBufferBytes ||
      nextMessages > this.options.maxBufferMessages
    ) {
      this.stats.backpressureOverflows++;
      this.stats.dropped++;

      this._emitMeta('socket:backpressure-overflow', {
        id: this.id,
        bytes,
        bufferBytes: this._bufferBytes,
        bufferedMessages: this._buffer.length,
        maxBufferBytes: this.options.maxBufferBytes,
        maxBufferMessages: this.options.maxBufferMessages,
        at: now()
      });

      if (this.options.closeOnBackpressureOverflow) {
        this.disconnect(1013, 'Backpressure overflow');
      }

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'backpressure_overflow'
      };
    }

    this._buffer.push({
      message,
      bytes,
      options
    });

    this._bufferBytes = nextBytes;
    this.stats.bufferedMessages++;
    this.stats.bufferedBytes += bytes;

    this._emitMeta('socket:buffer', {
      id: this.id,
      bytes,
      bufferBytes: this._bufferBytes,
      bufferedMessages: this._buffer.length,
      at: now()
    });

    return {
      accepted: true,
      flushed: false,
      buffered: true
    };
  }

  _writeNow(message, bytes = byteLength(message), options = {}) {
    if (!this._isWritable()) {
      this.stats.dropped++;

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'not_writable'
      };
    }

    let result;

    try {
      result = this.conn.send(message, {
        compress: options.compress
      });
    } catch (error) {
      this.stats.dropped++;
      this._emitError(error);

      return {
        accepted: false,
        flushed: false,
        dropped: true,
        reason: 'send_error'
      };
    }

    this._lastSentAt = now();
    this.stats.outboundPackets++;
    this.stats.outboundBytes += bytes;

    this._emitMeta('socket:send', {
      id: this.id,
      bytes,
      bufferedMessages: this._buffer.length,
      bufferBytes: this._bufferBytes,
      at: this._lastSentAt
    });

    if (isPromiseLike(result)) {
      this._blocked = true;
      this.stats.backpressure++;

      result
        .then((ok) => {
          if (ok !== false) {
            this._blocked = false;
            this.flushBuffer();
          } else {
            this._blocked = true;
            this._emitMeta('socket:backpressure', {
              id: this.id,
              async: true,
              at: now()
            });
          }
        })
        .catch((error) => {
          this._blocked = false;
          this._emitError(error);
        });

      return {
        accepted: true,
        flushed: false,
        pending: true
      };
    }

    if (result === false) {
      /**
       * Important:
       * WebSocketConnection.sendFrame() already wrote the frame before returning
       * false. False means "kernel buffer needs drain", not "message unsent".
       * So we must NOT enqueue this same message again.
       */
      this._blocked = true;
      this.stats.backpressure++;

      this._emitMeta('socket:backpressure', {
        id: this.id,
        async: false,
        at: now()
      });

      return {
        accepted: true,
        flushed: false
      };
    }

    return {
      accepted: true,
      flushed: true
    };
  }

  flushBuffer() {
    if (this.readyState !== 'OPEN') return false;
    if (this._blocked) return false;

    while (this._buffer.length > 0 && !this._blocked) {
      const entry = this._buffer[0];
      const result = this._writeNow(entry.message, entry.bytes, entry.options);

      if (!result.accepted) return false;

      this._buffer.shift();
      this._bufferBytes -= entry.bytes;
      if (this._bufferBytes < 0) this._bufferBytes = 0;

      if (!result.flushed) break;
    }

    if (this._buffer.length === 0) {
      this._bufferBytes = 0;

      this._emitMeta('socket:buffer-empty', {
        id: this.id,
        at: now()
      });
    }

    return this._buffer.length === 0 && !this._blocked;
  }

  _isWritable() {
    if (this._closed || this._closing) return false;
    if (!this.conn) return false;

    if (this.conn.isClosed === true) return false;

    const state = this.conn.readyState || this.conn.socket?.readyState;
    if (state && CLOSED_READY_STATES.has(state)) return false;

    if (this.conn.socket?.destroyed === true) return false;

    return typeof this.conn.send === 'function';
  }

  // ---------------------------------------------------------------------------
  // Inbound path
  // ---------------------------------------------------------------------------



    _handleMessage(payload, isBinary = false, meta = {}) {
    if (this._closed) return false;

    if (this._paused && meta.fromPaused !== true) {
      return this._queuePaused(payload, isBinary);
    }

    if (isBinary || Buffer.isBuffer(payload)) {
      if (!this.options.binaryAsPacket) {
        this.stats.binaryPackets++;
        this._lastSeenAt = now();

        this._emitMeta('socket:binary', {
          id: this.id,
          bytes: byteLength(payload),
          at: this._lastSeenAt
        });

        this._emitUserEvent('binary', [payload]);
        return true;
      }
    }

    const decoded = decode(payload, {
      ...this._protocolOptions,

      allowReservedEvents: true,
      allowLegacyAckSecond: true,

      maxPacketBytes: this.options.maxPacketBytes,
      maxEventNameBytes: this.options.maxEventNameBytes
    });

    if (!decoded.ok) {
      const error = decoded.error;

      if (error?.code === 'BAD_JSON' || error?.code === 'PACKET_PARSE_ERROR') {
        this.stats.parseErrors++;
      }

      try {
        this._emitMeta('socket:protocol-error', {
          id: this.id,
          error: compactError(error),
          summary: packetSummary({ kind: PACKET_KIND.INVALID }),
          at: now()
        });
      } catch {
        // ignore observability failures
      }

      return this._protocolError(
        error?.code || 'BAD_PACKET',
        error?.message || 'invalid event packet',
        error?.details || {
          summary: packetSummary(decoded)
        }
      );
    }

    const decodedPacket = decoded.packet;
    const bytes = decodedPacket.bytes || byteLength(payload);
    const raw = decodedPacket.raw ?? (
      Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload)
    );

    this._lastSeenAt = now();
    this.stats.inboundBytes += bytes;

    const packet = {
      socket: this,
      raw,
      bytes,

      event: decodedPacket.event,
      data: decodedPacket.data,
      ackId: decodedPacket.ackId,

      ackRequested: decodedPacket.hasAck === true,
      ack: null,

      protocol: packetSummary(decodedPacket),
      receivedAt: this._lastSeenAt
    };

    return this._dispatchPacket(packet);
  }

  _queuePaused(payload, isBinary = false) {
    const bytes = byteLength(payload);

    if (
      this._pausedQueue.length >= this.options.maxPausedBuffer ||
      this._pausedBytes + bytes > this.options.maxPausedBytes
    ) {
      this.stats.pausedDropped++;
      this.stats.dropped++;

      this._emitMeta('socket:paused-drop', {
        id: this.id,
        bytes,
        pausedBuffered: this._pausedQueue.length,
        pausedBytes: this._pausedBytes,
        at: now()
      });

      return false;
    }

    this._pausedQueue.push({ payload, isBinary });
    this._pausedBytes += bytes;
    this.stats.pausedBuffered++;

    return true;
  }

  pause() {
    this._paused = true;
    return this;
  }

  resume() {
    if (!this._paused) return this;

    this._paused = false;

    const queue = this._pausedQueue;
    this._pausedQueue = [];
    this._pausedBytes = 0;

    for (const entry of queue) {
      this._handleMessage(entry.payload, entry.isBinary, { fromPaused: true });
    }

    this._emitMeta('socket:resume', {
      id: this.id,
      replayed: queue.length,
      at: now()
    });

    return this;
  }

  _dispatchPacket(packet) {
    if (packet.event === ACK_EVENT) {
      return this._handleAck(packet.data, packet.ackId);
    }

    if (!this._rateLimitInbound(packet)) {
      const ack = packet.ackRequested ? this._makeAck(packet.ackId) : null;
      ack?.error?.('RATE_LIMITED', 'inbound event rate limit exceeded');

      return this._protocolError(
        'RATE_LIMITED',
        'inbound event rate limit exceeded',
        { event: packet.event }
      );
    }

    packet.ack = packet.ackRequested ? this._makeAck(packet.ackId) : null;

    if (this._inboundMiddleware.length > 0) {
      this._inboundChain = this._inboundChain
        .then(() => this._runInboundMiddleware(packet))
        .then((ok) => {
          if (ok === false) return;
          this._deliverPacket(packet);
        })
        .catch((error) => {
          this.stats.middlewareErrors++;
          this._emitError(error);
          packet.ack?.error?.('MIDDLEWARE_ERROR', error?.message || 'middleware error');
        });

      return true;
    }

    return this._deliverPacket(packet);
  }

  async _runInboundMiddleware(packet) {
    for (const fn of this._inboundMiddleware) {
      const result = await fn(packet);

      if (result === false) {
        this.stats.middlewareDenied++;

        this._emitMeta('socket:middleware-denied', {
          id: this.id,
          event: packet.event,
          at: now()
        });

        packet.ack?.error?.('MIDDLEWARE_DENIED', 'packet was denied by socket middleware');
        return false;
      }

      if (isPlainObject(result)) {
        if (typeof result.event === 'string') packet.event = result.event;
        if (Object.prototype.hasOwnProperty.call(result, 'data')) packet.data = result.data;
      }
    }

    return true;
  }

  _deliverPacket(packet) {
    this.stats.inboundPackets++;

    this._emitMeta('socket:receive', {
      id: this.id,
      event: packet.event,
      bytes: packet.bytes,
      ackRequested: packet.ackRequested,
      at: packet.receivedAt
    });

    if (this._reservedInbound.has(packet.event)) {
      this.stats.reservedInbound++;

      if (this._onReserved) {
        try {
          const result = this._onReserved(packet.event, packet.data, packet.ack);

          if (isPromiseLike(result)) {
            result.catch((error) => {
              this._emitError(error);
              packet.ack?.error?.('RESERVED_HANDLER_ERROR', error?.message || 'reserved handler error');
            });
          }

          if (result !== false) return true;
        } catch (error) {
          this._emitError(error);
          packet.ack?.error?.('RESERVED_HANDLER_ERROR', error?.message || 'reserved handler error');
          return false;
        }
      }

      packet.ack?.error?.('UNHANDLED_RESERVED_EVENT', `reserved event "${packet.event}" was not handled`);
      return false;
    }

    this._emitAny(packet.event, packet.data, packet.ack);

    const args = packet.ack ? [packet.data, packet.ack] : [packet.data];
    const handled = this._emitUserEvent(packet.event, args);

    if (!handled && packet.ack && this.options.ackNoListener) {
      packet.ack.error('NO_LISTENER', `no listener handled event "${packet.event}"`);
    }

    return handled;
  }

  _rateLimitInbound(packet) {
    const max = this.options.maxInboundPerWindow;
    if (!max || max <= 0) return true;

    const ts = now();

    if (ts - this._rate.start >= this.options.inboundWindowMs) {
      this._rate.start = ts;
      this._rate.count = 0;
    }

    this._rate.count++;

    return this._rate.count <= max;
  }

  // ---------------------------------------------------------------------------
  // ACK internals
  // ---------------------------------------------------------------------------

  _makeAck(ackId) {
    let sent = false;

    const ack = (payload) => {
      if (sent) return false;
      sent = true;
      return this._sendAck(ackId, payload);
    };

    ack.ok = (data = null) => ack({ ok: true, data });

    ack.error = (code = 'ACK_ERROR', message = 'ACK error', details = null) => {
      return ack(createErrorPayload(code, message, details));
    };

    ack.id = ackId;
    ack.sent = () => sent;

    return ack;
  }

  _sendAcksss(ackId, payload) {
    const packet = [ACK_EVENT, payload, ackId];
    const encoded = safeStringify(packet);

    if (encoded === null) {
      this._protocolError('ACK_ENCODE_FAILED', 'failed to encode ACK payload');
      return false;
    }

    this.stats.ackSent++;

    return this.rawSend(encoded, {
      system: true,
      compress: false
    });
  }

    _sendAck(ackId, payload) {
    let encoded;

    try {
      encoded = packAck(ackId, payload, {
        ...this._protocolOptions,

        maxPacketBytes: this.options.maxOutboundPacketBytes,
        maxEventNameBytes: this.options.maxEventNameBytes
      });
    } catch (error) {
      this._protocolError(
        error?.code || 'ACK_ENCODE_FAILED',
        error?.message || 'failed to encode ACK payload',
        {
          ackId,
          error: compactError(error)
        }
      );

      return false;
    }

    this.stats.ackSent++;

    return this.rawSend(encoded, {
      system: true,
      compress: false
    });
  }

  _handleAck(payload, incomingAckId) {
    let key = this._resolveAckKey(incomingAckId);
    let record = this._ackCallbacks.get(key);

    /**
     * Compatibility fallback:
     * Older drafts used [__ack__, ackId, response].
     * Current server format is [__ack__, response, ackId].
     */
    if (!record) {
      const altKey = this._resolveAckKey(payload);
      const altRecord = this._ackCallbacks.get(altKey);

      if (altRecord) {
        record = altRecord;
        key = altKey;
        payload = incomingAckId;
      }
    }

    if (!record) {
      this.stats.ackUnknown++;

      this._emitMeta('ack:unknown', {
        id: this.id,
        ackId: incomingAckId,
        at: now()
      });

      return false;
    }

    this._clearAck(key);
    this.stats.ackReceived++;

    try {
      record.callback(payload);
    } catch (error) {
      this._emitError(error);
    }

    this._emitMeta('ack:receive', {
      id: this.id,
      ackId: key,
      event: record.event,
      latencyMs: now() - record.createdAt,
      at: now()
    });

    return true;
  }

  _registerAck(ackId, { event, callback, timeoutMs, reject } = {}) {
    if (this._ackCallbacks.size >= this.options.maxAckCallbacks) {
      this._protocolError(
        'ACK_CALLBACK_LIMIT',
        `socket exceeded max ACK callbacks (${this.options.maxAckCallbacks})`,
        { event }
      );

      if (typeof reject === 'function') {
        reject(new Error('ACK callback limit exceeded'));
      }

      return false;
    }

    const ttl = toPositiveInt(timeoutMs, this.options.ackTimeoutMs);
    const createdAt = now();

    const timer = setTimeout(() => {
      const current = this._ackCallbacks.get(ackId);
      if (!current) return;

      this._ackCallbacks.delete(ackId);
      this.stats.ackTimeouts++;

      const error = new Error(`ACK timeout for event "${event}"`);
      error.code = 'ACK_TIMEOUT';
      error.event = event;
      error.ackId = ackId;

      if (typeof current.reject === 'function') {
        current.reject(error);
      }

      this._emitMeta('ack:timeout', {
        id: this.id,
        ackId,
        event,
        timeoutMs: ttl,
        at: now()
      });
    }, ttl);

    maybeUnref(timer);

    this._ackCallbacks.set(ackId, {
      event,
      callback,
      reject,
      timer,
      createdAt
    });

    this.stats.ackCreated++;

    this._emitMeta('ack:create', {
      id: this.id,
      ackId,
      event,
      timeoutMs: ttl,
      at: createdAt
    });

    return true;
  }

  _nextAckId() {
    let id = this._ackCounter++;

    if (this._ackCounter > Number.MAX_SAFE_INTEGER) {
      this._ackCounter = 1;
    }

    while (this._ackCallbacks.has(id)) {
      id = this._ackCounter++;
      if (this._ackCounter > Number.MAX_SAFE_INTEGER) this._ackCounter = 1;
    }

    return id;
  }

  _resolveAckKey(value) {
    if (this._ackCallbacks.has(value)) return value;

    const n = Number(value);
    if (Number.isFinite(n) && this._ackCallbacks.has(n)) return n;

    return value;
  }

  _clearAck(ackId) {
    const record = this._ackCallbacks.get(ackId);
    if (!record) return false;

    clearTimeout(record.timer);
    this._ackCallbacks.delete(ackId);

    return true;
  }

  _rejectAllAcks(error) {
    for (const [ackId, record] of Array.from(this._ackCallbacks.entries())) {
      clearTimeout(record.timer);

      if (typeof record.reject === 'function') {
        try {
          record.reject(error);
        } catch {
          // ignore
        }
      }

      this._emitMeta('ack:cancel', {
        id: this.id,
        ackId,
        event: record.event,
        reason: error?.message || 'socket closed',
        at: now()
      });
    }

    this._ackCallbacks.clear();
  }

  // ---------------------------------------------------------------------------
  // Validation / observability
  // ---------------------------------------------------------------------------

  _validateOutboundEvent(event, meta = {}) {
    const name = normalizeEventName(event);

    if (!name) {
      this._protocolError('BAD_EVENT_NAME', 'event name must be a non-empty string');
      return null;
    }

    if (byteLength(name) > this.options.maxEventNameBytes) {
      this._protocolError(
        'EVENT_NAME_TOO_LARGE',
        `event name exceeds ${this.options.maxEventNameBytes} bytes`,
        { eventBytes: byteLength(name) }
      );
      return null;
    }

    if (!meta.allowReserved && this._reservedOutbound.has(name) && !this._allowReservedOutbound) {
      this.stats.reservedOutboundBlocked++;
      this._protocolError('RESERVED_EVENT', `event "${name}" is reserved`);
      return null;
    }

    return name;
  }

  _protocolError(code, message, details = null) {
    this.stats.protocolErrors++;

    this._emitMeta('socket:protocol-error', {
      id: this.id,
      code,
      message,
      details,
      at: now()
    });

    if (this.options.closeOnProtocolError) {
      this.disconnect(1002, message);
    }

    return false;
  }

  _emitAny(event, data, ack) {
    if (this._anyListeners.size === 0) return;

    for (const fn of Array.from(this._anyListeners)) {
      try {
        fn(event, data, ack);
      } catch (error) {
        this._emitError(error);
      }
    }
  }

  _emitUserEvent(event, args = []) {
    try {
      /**
       * Node EventEmitter treats "error" specially and throws if no listener.
       * A remote user must never be able to crash the process by sending
       * ["error", ...].
       */
      if (event === 'error' && this.listenerCount('error') === 0) {
        this._emitMeta('socket:remote-error-event', {
          id: this.id,
          data: args[0],
          at: now()
        });

        return false;
      }

      return super.emit(event, ...args);
    } catch (error) {
      this._emitError(error);

      const ack = args.find((item) => typeof item === 'function' && item.id !== undefined);
      ack?.error?.('LISTENER_ERROR', error?.message || 'listener error');

      return false;
    }
  }

  _emitMeta(event, payload) {
    if (!this.options.observable) return false;

    try {
      super.emit(event, payload);
      super.emit('*', event, payload);
      return true;
    } catch {
      return false;
    }
  }

  _emitError(error) {
    this.stats.errors++;

    const payload = {
      id: this.id,
      error: compactError(error),
      at: now()
    };

    this._emitMeta('socket:error', payload);

    if (this.listenerCount('error') > 0) {
      try {
        super.emit('error', error);
      } catch {
        // Never let observability or userland error listeners crash socket internals.
      }
    }

    return false;
  }

  // ---------------------------------------------------------------------------
  // Introspection
  // ---------------------------------------------------------------------------

  metrics() {
    return {
      id: this.id,
      sid: this.sid,
      readyState: this.readyState,
      connected: this.connected,
      paused: this.paused,
      uptimeMs: this.uptimeMs,

      rooms: this._joinedRooms.size,
      roomNames: Array.from(this._joinedRooms),

      bufferBytes: this._bufferBytes,
      bufferedMessages: this._buffer.length,
      pendingAcks: this._ackCallbacks.size,

      lastSeenAt: this._lastSeenAt,
      lastSentAt: this._lastSentAt,

      ...this.stats
    };
  }

  snapshot({ includeData = false } = {}) {
    const out = {
      id: this.id,
      sid: this.sid,
      readyState: this.readyState,
      connected: this.connected,
      paused: this.paused,
      createdAt: this._createdAt,
      uptimeMs: this.uptimeMs,
      rooms: Array.from(this._joinedRooms),
      buffer: {
        bytes: this._bufferBytes,
        messages: this._buffer.length
      },
      ack: {
        pending: this._ackCallbacks.size,
        nextId: this._ackCounter
      },
      stats: { ...this.stats }
    };

    if (includeData) {
      out.data = this.data;
    }

    return out;
  }
}
