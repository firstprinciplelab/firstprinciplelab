'use strict';

import net from 'node:net';
import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { frameMessage, FRAME_TYPE } from '../utils/Framer.js';
import { FrameParser } from '../utils/FrameParser.js';
import { WriteQueue } from '../utils/WriteQueue.js';
import { COMPRESSION_ALGO, compress, decompress, shouldCompress } from '../utils/Compression.js';
import { stringifyJson } from '../utils/JsonStringify.js';
import { parseJsonBuffer } from '../utils/JsonParse.js';
import { BoundedRingQueue } from '../flow/BoundedRingQueue.js';
import { ProtocolNegotiator } from '../protocol/ProtocolNegotiator.js';
import { CAPABILITY } from '../protocol/constants.js';
import { TcpCapacityError, TcpDeliveryError, TcpStateError, TcpTimeoutError } from '../errors/TcpError.js';
import { CLIENT_STATE } from './ClientState.js';
import { ReconnectPolicy } from './ReconnectPolicy.js';
import { ClientAckManager } from './ClientAckManager.js';

function byteLength(value) {
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 0; }
}

function abortReason(signal) {
  return signal?.reason instanceof Error ? signal.reason : new Error('ABORTED');
}

function delay(ms, options = {}) {
  return new Promise((resolve, reject) => {
    let timer;
    const signal = options.signal;
    const cleanup = () => signal?.removeEventListener?.('abort', onAbort);
    const onAbort = () => { if (timer) clearTimeout(timer); cleanup(); reject(abortReason(signal)); };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    timer = setTimeout(() => { cleanup(); resolve(); }, Math.max(0, ms));
    if (options.unrefTimers) timer.unref?.();
  });
}

function normalizeCompression(options = {}) {
  return {
    enabled: options.enabled === true,
    algorithm: options.algorithm || COMPRESSION_ALGO.DEFLATE,
    thresholdBytes: Math.max(0, Number(options.thresholdBytes) || 1024),
    level: Number.isFinite(options.level) ? options.level : 6,
    maxInputBytes: Math.max(1, Number(options.maxInputBytes) || 8 * 1024 * 1024),
    maxInflateBytes: Math.max(1, Number(options.maxInflateBytes) || 8 * 1024 * 1024),
    maxRatio: Math.max(0, Number(options.maxRatio) || 100),
    ratioGraceBytes: Math.max(0, Number(options.ratioGraceBytes) || 64 * 1024),
    timeoutMs: Math.max(0, Number(options.timeoutMs) || 10_000),
  };
}

/**
 * Backward-compatible RawNode TCP client with enterprise lifecycle, capacity,
 * reconnect, negotiated compression and acknowledgement semantics.
 */
export default class TcpClient extends EventEmitter {
  constructor(host, port, options = {}, internal = {}) {
    super();
    this.host = String(host || '127.0.0.1');
    this.port = Number(port);
    if (!Number.isInteger(this.port) || this.port < 0 || this.port > 65535) throw new TypeError('TCP client port must be an integer between 0 and 65535');

    this.options = {
      connectTimeoutMs: Math.max(0, Number(options.connectTimeoutMs) || 10_000),
      closeTimeoutMs: Math.max(0, Number(options.closeTimeoutMs) || 5_000),
      maxFrameSize: Math.max(1, Number(options.maxFrameSize) || 8 * 1024 * 1024),
      maxFramesPerPush: Math.max(1, Number(options.maxFramesPerPush) || 100_000),
      ackTimeoutMs: Math.max(0, Number(options.ackTimeoutMs) || 10_000),
      maxPendingAcks: Math.max(1, Number(options.maxPendingAcks) || 10_000),
      maxQueueBytes: Math.max(1, Number(options.maxQueueBytes) || 16 * 1024 * 1024),
      maxQueueItems: Math.max(1, Number(options.maxQueueItems) || 10_000),
      maxSocketWritableBytes: Math.max(0, Number(options.maxSocketWritableBytes) || 64 * 1024 * 1024),
      maxOfflineQueueBytes: Math.max(1, Number(options.maxOfflineQueueBytes) || 16 * 1024 * 1024),
      maxOfflineQueueItems: Math.max(1, Number(options.maxOfflineQueueItems) || 10_000),
      offlineQueue: options.offlineQueue !== false,
      noDelay: options.noDelay !== false,
      keepAlive: options.keepAlive !== false,
      keepAliveInitialDelay: Math.max(0, Number(options.keepAliveInitialDelay) || 30_000),
      wireFormat: options.wireFormat === 'array' ? 'array' : 'object',
      unrefTimers: options.unrefTimers === true,
      jsonWorker: options.jsonWorker || { enabled: false },
      stringifyWorker: options.stringifyWorker || { enabled: false },
      heartbeat: {
        enabled: options.heartbeat?.enabled === true,
        intervalMs: Math.max(250, Number(options.heartbeat?.intervalMs) || 25_000),
        timeoutMs: Math.max(250, Number(options.heartbeat?.timeoutMs) || 10_000),
      },
      socketFactory: typeof options.socketFactory === 'function' ? options.socketFactory : null,
      socketOptions: options.socketOptions || {},
    };
    this.options.compression = normalizeCompression(options.compression);
    this.reconnectPolicy = new ReconnectPolicy(options.reconnect);
    this.negotiator = new ProtocolNegotiator({
      versions: [2, 1],
      capabilities: [CAPABILITY.TYPED_COMPRESSION, CAPABILITY.CANCELLATION, CAPABILITY.DEADLINES, CAPABILITY.HEARTBEAT],
      compression: [COMPRESSION_ALGO.NONE, this.options.compression.algorithm],
    });

    this.state = CLIENT_STATE.IDLE;
    this.socket = null;
    this.writer = null;
    this.parser = null;
    this._parser = null;
    this._socketUsed = false;
    this._liveSockets = new WeakSet();
    this._connectPromise = null;
    this._closePromise = null;
    this._intentionalClose = false;
    this._reconnectAttempt = 0;
    this._reconnectController = null;
    this._outChain = Promise.resolve();
    this._inChain = Promise.resolve();
    this._compression = { active: false, algorithm: COMPRESSION_ALGO.NONE, mode: 'none', typed: false };
    this._offline = new BoundedRingQueue(this.options.maxOfflineQueueItems);
    this._offlineBytes = 0;
    this._heartbeatTimer = null;
    this._heartbeatDeadline = null;
    this._lastPongAt = 0;
    this._lastActivityAt = 0;
    this.acks = new ClientAckManager({ timeoutMs: this.options.ackTimeoutMs, maxPending: this.options.maxPendingAcks, unrefTimers: this.options.unrefTimers });
    this.metrics = {
      createdAt: Date.now(), connects: 0, reconnects: 0, disconnects: 0,
      framesIn: 0, framesOut: 0, bytesIn: 0, bytesOut: 0,
      eventsIn: 0, eventsOut: 0, controlsIn: 0, controlsOut: 0,
      compressionInBytes: 0, compressionOutBytes: 0, protocolErrors: 0,
      offlineQueued: 0, offlineDropped: 0, offlineCancelled: 0, lastError: null,
    };

    // Preserve the original RawNode TCP surface: plain clients expose a Socket,
    // WriteQueue, and parser immediately after construction. Secure subclasses
    // defer creation until their TLS options have been initialized.
    if (internal.deferSocketInitialization !== true) this._primeSocket();
  }

  isConnected() { return this.state === CLIENT_STATE.CONNECTED && !!this.socket && !this.socket.destroyed; }
  get connected() { return this.isConnected(); }

  connect(options = {}) {
    return this.connectAsync(options);
  }

  connectAsync(options = {}) {
    if (this.isConnected()) return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;
    if (this.state === CLIENT_STATE.CLOSING) return Promise.reject(new TcpStateError('TCP client is closing', { code: 'TCP_CLIENT_CLOSING' }));
    if (this.state === CLIENT_STATE.CLOSED && options.reopen !== true) return Promise.reject(new TcpStateError('TCP client is closed', { code: 'TCP_CLIENT_CLOSED' }));
    if (this.state === CLIENT_STATE.CLOSED && options.reopen === true) {
      this._closePromise = null;
      this.acks = new ClientAckManager({ timeoutMs: this.options.ackTimeoutMs, maxPending: this.options.maxPendingAcks, unrefTimers: this.options.unrefTimers });
      this.state = CLIENT_STATE.IDLE;
    }
    this._intentionalClose = false;
    this.state = this._reconnectAttempt > 0 ? CLIENT_STATE.RECONNECTING : CLIENT_STATE.CONNECTING;
    this._connectPromise = this._openSocket(options).finally(() => { this._connectPromise = null; });
    return this._connectPromise;
  }

  _createSocket() {
    if (this.options.socketFactory) return this.options.socketFactory({ host: this.host, port: this.port, options: this.options });
    return new net.Socket(this.options.socketOptions);
  }

  _primeSocket() {
    if (this.socket && !this.socket.destroyed && !this._socketUsed) return this.socket;
    const socket = this._createSocket();
    if (!socket || typeof socket.on !== 'function' || typeof socket.write !== 'function') throw new TypeError('socketFactory must return a Duplex-compatible socket');
    this._installSocketResources(socket);
    this._socketUsed = false;
    return socket;
  }

  _installSocketResources(socket) {
    this.socket = socket;
    this._parser = new FrameParser({
      mode: 'auto',
      maxFrameSize: this.options.maxFrameSize,
      maxFramesPerPush: this.options.maxFramesPerPush,
      onFrame: (payload, type, meta) => {
        this._inChain = this._inChain.then(() => this._onFrame(payload, type, meta)).catch((error) => this._handleProtocolError(error));
      },
      onError: (error) => this._handleProtocolError(error),
    });
    this.parser = this._parser;
    this.writer = new WriteQueue(socket, {
      maxQueueBytes: this.options.maxQueueBytes,
      maxQueueItems: this.options.maxQueueItems,
      maxSocketWritableBytes: this.options.maxSocketWritableBytes,
      overflow: 'disconnect',
    });
    this.writer.on('overflow', (error) => this._emitError(error));
    return socket;
  }

  _readyEvent() { return 'connect'; }
  _beginConnect(socket) { socket.connect(this.port, this.host); }

  async _openSocket(options = {}) {
    let socket = this.socket;
    if (!socket || socket.destroyed || this._socketUsed) {
      socket = this._createSocket();
      if (!socket || typeof socket.on !== 'function' || typeof socket.write !== 'function') throw new TypeError('socketFactory must return a Duplex-compatible socket');
      this._installSocketResources(socket);
    }
    this._socketUsed = true;

    const readyEvent = this._readyEvent();
    const signal = options.signal;
    const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.options.connectTimeoutMs));
    await new Promise((resolve, reject) => {
      let timer = null;
      let settled = false;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener?.('abort', onAbort);
        socket.off(readyEvent, onReady);
        socket.off('error', onInitialError);
        socket.off('close', onInitialClose);
      };
      const finish = (fn, value) => { if (settled) return; settled = true; cleanup(); fn(value); };
      const onReady = () => finish(resolve);
      const onInitialError = (error) => finish(reject, error);
      const onInitialClose = () => finish(reject, new TcpDeliveryError('TCP connection closed during handshake', { code: 'TCP_CONNECT_CLOSED', delivery: 'not_admitted' }));
      const onAbort = () => { const error = abortReason(signal); try { socket.destroy(error); } catch {} finish(reject, error); };
      socket.once(readyEvent, onReady);
      socket.once('error', onInitialError);
      socket.once('close', onInitialClose);
      if (signal?.aborted) return onAbort();
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const error = new TcpTimeoutError('TCP client connect timed out', { code: 'TCP_CONNECT_TIMEOUT', meta: { host: this.host, port: this.port, timeoutMs } });
          try { socket.destroy(error); } catch {}
          finish(reject, error);
        }, timeoutMs);
        if (this.options.unrefTimers) timer.unref?.();
      }
      this._beginConnect(socket);
    }).catch((error) => {
      this.state = CLIENT_STATE.FAILED;
      this.metrics.lastError = { code: error?.code, message: error?.message, at: Date.now() };
      throw error;
    });

    this._attachLiveSocket(socket);
    this.state = CLIENT_STATE.CONNECTED;
    this._reconnectAttempt = 0;
    this.metrics.connects++;
    this._lastActivityAt = Date.now();
    this._configureSocket(socket);
    this._startHeartbeat();
    this.emit('connect');
    this.emit('ready', this);
    await this._flushOffline();
    return this;
  }

  _attachLiveSocket(socket) {
    if (this._liveSockets.has(socket)) return;
    this._liveSockets.add(socket);
    socket.on('data', (chunk) => {
      this.metrics.bytesIn += chunk.length;
      this._lastActivityAt = Date.now();
      try { this._parser.push(chunk); } catch (error) { this._handleProtocolError(error); try { socket.destroy(error); } catch {} }
    });
    socket.on('error', (error) => {
      this.metrics.lastError = { code: error?.code, message: error?.message, at: Date.now() };
      this._emitError(error);
    });
    socket.once('close', (hadError) => this._onClose(socket, hadError));
    socket.on('timeout', () => {
      const error = new TcpTimeoutError('TCP client socket timed out', { code: 'TCP_CLIENT_SOCKET_TIMEOUT' });
      this.emit('timeout', error);
      try { socket.destroy(error); } catch {}
    });
  }

  _configureSocket(socket) {
    try { socket.setNoDelay?.(this.options.noDelay); } catch {}
    try { socket.setKeepAlive?.(this.options.keepAlive, this.options.keepAliveInitialDelay); } catch {}
  }

  _onClose(socket, hadError) {
    if (socket !== this.socket) return;
    this._stopHeartbeat();
    this.writer?.close?.();
    this.writer = null;
    this.metrics.disconnects++;
    const wasIntentional = this._intentionalClose || this.state === CLIENT_STATE.CLOSING || this.state === CLIENT_STATE.CLOSED;
    if (!wasIntentional) this.acks.rejectAll(new TcpDeliveryError('TCP connection closed before acknowledgement', { code: 'TCP_ACK_DISCONNECTED', delivery: 'ambiguous' }));
    this.emit('disconnect', { hadError: !!hadError, intentional: wasIntentional });
    if (wasIntentional) {
      this.state = CLIENT_STATE.CLOSED;
      return;
    }
    this.state = CLIENT_STATE.IDLE;
    void this._scheduleReconnect();
  }

  async _scheduleReconnect() {
    const attempt = ++this._reconnectAttempt;
    if (!this.reconnectPolicy.allows(attempt) || this._intentionalClose) return;
    this.metrics.reconnects++;
    this.state = CLIENT_STATE.RECONNECTING;
    this._reconnectController?.abort?.();
    const controller = new AbortController();
    this._reconnectController = controller;
    const waitMs = this.reconnectPolicy.delay(attempt);
    this.emit('reconnecting', { attempt, waitMs });
    try {
      await delay(waitMs, { signal: controller.signal, unrefTimers: this.options.unrefTimers });
      await this.connectAsync({ reopen: true });
      this.emit('reconnected', { attempt });
    } catch (error) {
      if (controller.signal.aborted || this._intentionalClose) return;
      this.emit('reconnectError', error, { attempt });
      void this._scheduleReconnect();
    }
  }

  /** Backward-compatible callback ACK API. */
  send(event, data, ack) {
    const operation = this._sendEvent(event, data, typeof ack === 'function' ? { callback: ack } : {});
    operation.catch((error) => this._emitError(error));
    return this;
  }

  notify(event, data, options = {}) { return this._sendEvent(event, data, options); }

  request(event, data, options = {}) {
    const { id, promise } = this.acks.create(null, options);
    const packet = { e: String(event), d: data, i: id };
    const send = this._sendPacketAsync(packet, options);
    return send.then(
      () => promise,
      (error) => { this.acks.reject(id, error, { notifyCallback: false, delivery: error?.delivery || 'not_admitted' }); return promise; },
    );
  }

  emitWithAck(event, data, options = {}) { return this.request(event, data, options); }

  timeout(timeoutMs) {
    return Object.freeze({
      request: (event, data, options = {}) => this.request(event, data, { ...options, timeoutMs }),
      emitWithAck: (event, data, options = {}) => this.request(event, data, { ...options, timeoutMs }),
    });
  }

  _sendEvent(event, data, options = {}) {
    const name = String(event || '');
    if (!name) return Promise.reject(new TypeError('TCP event name is required'));
    let packet;
    let tracked = null;
    if (options.callback) {
      tracked = this.acks.create(options.callback, options);
      packet = { e: name, d: data, i: tracked.id };
    } else packet = this.options.wireFormat === 'array' ? [name, data] : { e: name, d: data };
    this.metrics.eventsOut++;
    const sent = this._sendPacketAsync(packet, options);
    if (!tracked) return sent;
    return sent.then(
      () => tracked.promise.catch(() => undefined),
      (error) => { this.acks.reject(tracked.id, error, { delivery: error?.delivery || 'not_admitted' }); return tracked.promise.catch(() => undefined); },
    );
  }

  sendBinary(payload, options = {}) {
    const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    return this._sendFramed(FRAME_TYPE.BINARY, body, options);
  }

  sendControl(message, options = {}) {
    return this._sendFramed(FRAME_TYPE.CONTROL, Buffer.from(JSON.stringify(message), 'utf8'), options);
  }

  ping(options = {}) {
    const startedAt = Date.now();
    return new Promise((resolve, reject) => {
      let timer;
      const onPong = (message) => { cleanup(); resolve({ rttMs: Date.now() - startedAt, message }); };
      const cleanup = () => { if (timer) clearTimeout(timer); this.off('pong', onPong); };
      this.on('pong', onPong);
      const timeoutMs = Math.max(1, Number(options.timeoutMs) || this.options.heartbeat.timeoutMs);
      timer = setTimeout(() => { cleanup(); reject(new TcpTimeoutError('TCP ping timed out', { code: 'TCP_PING_TIMEOUT' })); }, timeoutMs);
      if (this.options.unrefTimers) timer.unref?.();
      this.sendControl({ t: 'ping', ts: startedAt }).catch((error) => { cleanup(); reject(error); });
    });
  }

  cancel(messageId, reason = 'CLIENT_CANCELLED') {
    return this.sendControl({ t: 'cancel', id: String(messageId), reason });
  }

  _sendPacketAsync(packet, options = {}) {
    const operation = async () => {
      const raw = await stringifyJson(packet, { worker: this.options.stringifyWorker, signal: options.signal });
      let body = raw;
      let type = FRAME_TYPE.JSON;
      if (this._compression.active) {
        const typed = this._compression.mode === 'typed';
        const useCompression = typed ? shouldCompress(raw.length, this.options.compression.thresholdBytes) : true;
        if (useCompression) {
          body = await compress(this._compression.algorithm, raw, {
            level: this.options.compression.level,
            maxInputBytes: this.options.compression.maxInputBytes,
            timeoutMs: this.options.compression.timeoutMs,
            signal: options.signal,
            unrefTimers: this.options.unrefTimers,
          });
          type = typed ? FRAME_TYPE.COMPRESSED_JSON : FRAME_TYPE.JSON;
          this.metrics.compressionOutBytes += body.length;
        }
      }
      return this._sendFramed(type, body, options);
    };
    this._outChain = this._outChain.then(operation, operation);
    return this._outChain;
  }

  _sendFramed(type, body, options = {}) {
    const [header, framedBody] = frameMessage(body, type);
    const bytes = header.length + framedBody.length;
    if (!this.isConnected() || !this.writer) {
      if (!this.options.offlineQueue || options.offline === false) return Promise.reject(new TcpDeliveryError('TCP client is not connected', { code: 'TCP_CLIENT_NOT_CONNECTED', delivery: 'not_admitted' }));
      return this._queueOffline({ header, body: framedBody, bytes, signal: options.signal });
    }
    this.metrics.framesOut++;
    this.metrics.bytesOut += bytes;
    this._lastActivityAt = Date.now();
    return this.writer.writeAsync(header, framedBody, { signal: options.signal });
  }

  _queueOffline(item) {
    if (item.signal?.aborted) return Promise.reject(abortReason(item.signal));
    if (this._offline.full || this._offlineBytes + item.bytes > this.options.maxOfflineQueueBytes) {
      this.metrics.offlineDropped++;
      return Promise.reject(new TcpCapacityError('TCP client offline queue capacity exceeded', {
        code: 'TCP_CLIENT_OFFLINE_CAPACITY',
        meta: { queuedItems: this._offline.size, queuedBytes: this._offlineBytes, maxItems: this.options.maxOfflineQueueItems, maxBytes: this.options.maxOfflineQueueBytes },
      }));
    }
    return new Promise((resolve, reject) => {
      const entry = { ...item, resolve, reject, onAbort: null, cancelled: false };
      if (item.signal) {
        entry.onAbort = () => {
          if (entry.cancelled) return;
          entry.cancelled = true;
          const removed = this._offline.removeWhere((candidate) => candidate === entry);
          if (removed) {
            this._offlineBytes = Math.max(0, this._offlineBytes - entry.bytes);
            this.metrics.offlineCancelled++;
            reject(abortReason(item.signal));
            this.emit('offlineCancelled', this.pressure());
          }
        };
        item.signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this._offline.push(entry);
      this._offlineBytes += item.bytes;
      this.metrics.offlineQueued++;
      this.emit('offlineQueued', this.pressure());
    });
  }

  async _flushOffline() {
    while (this.isConnected() && this.writer && this._offline.size > 0) {
      const entry = this._offline.shift();
      this._offlineBytes -= entry.bytes;
      entry.signal?.removeEventListener?.('abort', entry.onAbort);
      if (entry.cancelled) continue;
      try {
        this.metrics.framesOut++;
        this.metrics.bytesOut += entry.bytes;
        await this.writer.writeAsync(entry.header, entry.body, { signal: entry.signal });
        entry.resolve({ accepted: true, queuedOffline: true, bytes: entry.bytes });
      } catch (error) {
        entry.reject(error);
        if (!this.isConnected()) break;
      }
    }
  }

  async _onFrame(payload, type) {
    this.metrics.framesIn++;
    this._lastActivityAt = Date.now();
    if (type === FRAME_TYPE.CONTROL) {
      this.metrics.controlsIn++;
      let message;
      try { message = await parseJsonBuffer(payload, { worker: { enabled: false } }); }
      catch (error) { throw new TcpDeliveryError('Invalid TCP control frame', { code: 'TCP_BAD_CONTROL_JSON', cause: error }); }
      return this._handleControl(message);
    }

    if (type === FRAME_TYPE.BINARY || type === FRAME_TYPE.STREAM) {
      this.emit('frame', type, payload);
      if (type === FRAME_TYPE.BINARY) this.emit('binary', payload);
      return;
    }
    if (type === FRAME_TYPE.ERROR) {
      let value = payload;
      try { value = JSON.parse(payload.toString('utf8')); } catch {}
      this.emit('remoteError', value);
      return;
    }
    if (type !== FRAME_TYPE.JSON && type !== FRAME_TYPE.COMPRESSED_JSON) {
      this.emit('frame', type, payload);
      return;
    }

    let decoded = payload;
    if (type === FRAME_TYPE.COMPRESSED_JSON) {
      if (!this._compression.active) throw new TcpDeliveryError('Received unnegotiated compressed frame', { code: 'TCP_UNNEGOTIATED_COMPRESSION' });
      decoded = await this._decompress(payload);
    } else if (this._compression.active && this._compression.mode === 'legacy') {
      try { decoded = await this._decompress(payload); }
      catch { decoded = payload; }
    }

    const message = await parseJsonBuffer(decoded, { worker: this.options.jsonWorker });
    this.emit('packet', message);
    let event;
    let data;
    let ackRequestId = null;
    let ackResponseId = null;
    if (Array.isArray(message)) { event = message[0]; data = message[1]; }
    else if (message && typeof message === 'object') {
      event = message.e || message.event;
      data = message.d ?? message.data;
      ackRequestId = message.i ?? message.ackId;
      ackResponseId = message.a ?? message.ack;
    }
    if (ackResponseId != null) { this.acks.resolve(ackResponseId, data); return; }
    const ack = ackRequestId != null ? (value) => this._sendPacketAsync({ a: ackRequestId, d: value }) : null;
    if (typeof event === 'string' && event) {
      this.metrics.eventsIn++;
      this.emit(event, data, ack);
    }
  }

  async _decompress(payload) {
    const output = await decompress(this._compression.algorithm, payload, {
      maxInputBytes: this.options.compression.maxInputBytes,
      maxOutputBytes: this.options.compression.maxInflateBytes,
      maxRatio: this.options.compression.maxRatio,
      ratioGraceBytes: this.options.compression.ratioGraceBytes,
      timeoutMs: this.options.compression.timeoutMs,
      unrefTimers: this.options.unrefTimers,
    });
    this.metrics.compressionInBytes += payload.length;
    return output;
  }

  async _handleControl(message) {
    if (!message || typeof message !== 'object') return;
    if (message.t === 'hello') {
      if (this.options.compression.enabled) {
        const hello = this.negotiator.hello({
          v: 2,
          compression: this.options.compression.algorithm,
          features: { compression: { typed: true } },
        });
        await this.sendControl(hello);
      }
      this.emit('hello', message);
      return;
    }
    if (message.t === 'hello_ack') {
      const algorithm = message.compression;
      if (algorithm && algorithm !== COMPRESSION_ALGO.NONE) {
        const typed = message.compressionMode === 'typed' || (message.capabilities || []).includes(CAPABILITY.TYPED_COMPRESSION);
        this._compression = { active: true, algorithm, mode: typed ? 'typed' : 'legacy', typed };
      }
      this.emit('negotiated', { ...this._compression, message });
      return;
    }
    if (message.t === 'ping') { await this.sendControl({ t: 'pong', ts: message.ts || Date.now() }); return; }
    if (message.t === 'pong') { this._lastPongAt = Date.now(); this.emit('pong', message); return; }
    if (message.t === 'server_draining') this.emit('serverDraining', message);
    if (message.t === 'disconnect') this.emit('remoteDisconnect', message);
    this.emit('control', message);
  }

  _handleProtocolError(error) {
    this.metrics.protocolErrors++;
    this.metrics.lastError = { code: error?.code, message: error?.message, at: Date.now() };
    this.emit('protocolError', error);
  }

  _emitError(error) {
    this.metrics.lastError = { code: error?.code, message: error?.message, at: Date.now() };
    if (this.listenerCount('error') > 0) this.emit('error', error);
    else this.emit('clientError', error);
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    if (!this.options.heartbeat.enabled) return;
    const tick = async () => {
      if (!this.isConnected()) return;
      try {
        await this.ping({ timeoutMs: this.options.heartbeat.timeoutMs });
      } catch (error) {
        this.emit('heartbeatTimeout', error);
        try { this.socket?.destroy(error); } catch {}
        return;
      }
      this._heartbeatTimer = setTimeout(tick, this.options.heartbeat.intervalMs);
      if (this.options.unrefTimers) this._heartbeatTimer.unref?.();
    };
    this._heartbeatTimer = setTimeout(tick, this.options.heartbeat.intervalMs);
    if (this.options.unrefTimers) this._heartbeatTimer.unref?.();
  }

  _stopHeartbeat() {
    if (this._heartbeatTimer) clearTimeout(this._heartbeatTimer);
    if (this._heartbeatDeadline) clearTimeout(this._heartbeatDeadline);
    this._heartbeatTimer = null;
    this._heartbeatDeadline = null;
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close(options = {}) {
    this._intentionalClose = true;
    this._reconnectController?.abort?.(new Error('CLIENT_CLOSING'));
    this._stopHeartbeat();
    if (this.state === CLIENT_STATE.CLOSED) return;
    this.state = CLIENT_STATE.CLOSING;
    const drain = options.drain !== false;
    const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.options.closeTimeoutMs));
    if (drain && this.writer) {
      let drainTimer = null;
      try {
        const timeout = timeoutMs > 0 ? new Promise((_, reject) => {
          drainTimer = setTimeout(() => reject(new TcpTimeoutError('TCP client drain timed out', { code: 'TCP_CLIENT_DRAIN_TIMEOUT' })), timeoutMs);
          if (this.options.unrefTimers) drainTimer.unref?.();
        }) : new Promise(() => {});
        await Promise.race([this.writer.waitForIdle(), timeout]);
      } catch (error) { this.emit('drainTimeout', error); }
      finally { if (drainTimer) clearTimeout(drainTimer); }
    }
    const socket = this.socket;
    if (socket && !socket.destroyed && !this.isConnected() && socket.connecting !== true) {
      try { socket.destroy(); } catch {}
    } else if (socket && !socket.destroyed) {
      await new Promise((resolve) => {
        let timer = null;
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          socket.off('close', finish);
          resolve();
        };
        socket.once('close', finish);
        if (timeoutMs > 0) {
          timer = setTimeout(() => { try { socket.destroy(); } catch {} finish(); }, timeoutMs);
          if (this.options.unrefTimers) timer.unref?.();
        }
        try { socket.end(); } catch { try { socket.destroy(); } catch {} finish(); }
      });
    }
    this.acks.close(new TcpDeliveryError('TCP client closed', { code: 'TCP_CLIENT_CLOSED', delivery: 'not_admitted' }));
    this._offline.clear((entry) => {
      entry.signal?.removeEventListener?.('abort', entry.onAbort);
      entry.reject(new TcpDeliveryError('TCP client closed before offline message was sent', { code: 'TCP_OFFLINE_CLOSED', delivery: 'not_admitted' }));
    });
    this._offlineBytes = 0;
    this.writer?.close?.();
    this.state = CLIENT_STATE.CLOSED;
    this.emit('close');
  }

  destroy(error = null) {
    this._intentionalClose = true;
    this._reconnectController?.abort?.(error || new Error('CLIENT_DESTROYED'));
    this._stopHeartbeat();
    const reason = error || new TcpDeliveryError('TCP client destroyed', { code: 'TCP_CLIENT_DESTROYED', delivery: 'ambiguous' });
    try { this.socket?.destroy(reason); } catch {}
    this.writer?.close?.(reason);
    this.acks.close(reason);
    this._offline.clear((entry) => { entry.signal?.removeEventListener?.('abort', entry.onAbort); entry.reject(reason); });
    this._offlineBytes = 0;
    this.state = CLIENT_STATE.CLOSED;
  }

  ref() { this.socket?.ref?.(); this._heartbeatTimer?.ref?.(); return this; }
  unref() { this.socket?.unref?.(); this._heartbeatTimer?.unref?.(); return this; }

  pressure() {
    return {
      state: this.state,
      connected: this.isConnected(),
      writer: this.writer?.snapshot?.() || null,
      offline: { items: this._offline.size, bytes: this._offlineBytes, maxItems: this.options.maxOfflineQueueItems, maxBytes: this.options.maxOfflineQueueBytes },
      acknowledgements: this.acks.snapshot(),
      saturated: this._offline.full || this._offlineBytes >= this.options.maxOfflineQueueBytes || this.writer?.bufferedBytes >= this.options.maxQueueBytes,
    };
  }

  health() {
    return {
      status: this.isConnected() ? 'healthy' : (this.state === CLIENT_STATE.RECONNECTING ? 'degraded' : 'unhealthy'),
      state: this.state,
      host: this.host,
      port: this.port,
      connected: this.isConnected(),
      compression: { ...this._compression },
      reconnect: { attempt: this._reconnectAttempt, policy: this.reconnectPolicy.snapshot() },
      pressure: this.pressure(),
      metrics: this.snapshot(),
    };
  }

  snapshot() {
    return {
      ...this.metrics,
      uptimeMs: Date.now() - this.metrics.createdAt,
      state: this.state,
      connected: this.isConnected(),
      pendingAcks: this.acks.size,
      lastActivityAt: this._lastActivityAt || null,
      lastPongAt: this._lastPongAt || null,
    };
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export { CLIENT_STATE, ReconnectPolicy, ClientAckManager };
