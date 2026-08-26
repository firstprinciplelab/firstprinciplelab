'use strict';

import net from 'node:net';
import tls from 'node:tls';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { authenticateConnection } from './auth.js';
import {
  RawMongoAbortError, RawMongoBackpressureError, RawMongoCommandError, RawMongoConnectionError,
  RawMongoPoolClosedError, RawMongoPoolTimeoutError, RawMongoProtocolError, RawMongoTimeoutError,
  normalizeMongoError,
} from '../errors.js';
import { WireProtocol, OP_MSG_FLAGS } from './protocol.js';
import { Deadline } from './deadline.js';
import { BoundedDeque } from './bounded-deque.js';
import { WaitQueue } from './wait-queue.js';
import { ResourceBudget } from './resource-budget.js';

const KiB = 1024;
const MiB = 1024 * KiB;
const now = () => performance.now();

function commandName(document) { return Object.keys(document || {}).find((key) => key[0] !== '$') || 'unknown'; }
function safeEmit(emitter, name, payload) {
  if (name === 'error' && emitter.listenerCount('error') === 0) emitter.emit('connectionError', payload);
  else emitter.emit(name, payload);
}
function timeoutError(message, options = {}) { return new RawMongoTimeoutError(message, options); }

function payloadBytes(payload) {
  const value = Number(payload?.byteLength ?? payload?.length ?? 0);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function releasePayload(payload) {
  try { payload?.release?.(); } catch {}
}

/** Write a Buffer or segmented RawBSON WireMessage without coalescing. */
function writePayload(socket, payload, onFlushed = null) {
  if (Array.isArray(payload?.segments)) {
    const canCork = typeof socket.cork === 'function' && typeof socket.uncork === 'function';
    let accepted = true;
    if (canCork) socket.cork();
    try {
      for (let index = 0; index < payload.segments.length; index++) {
        const callback = index === payload.segments.length - 1 ? onFlushed : undefined;
        if (socket.write(payload.segments[index], callback) === false) accepted = false;
      }
    } finally {
      if (canCork) process.nextTick(() => { if (!socket.destroyed && !socket.writableEnded) socket.uncork(); });
    }
    return accepted;
  }
  return socket.write(payload, onFlushed || undefined);
}

function settleOutboundItem(item, error = null) {
  if (!item || item.flushed) return false;
  item.flushed = true;
  item.reservation?.release?.();
  releasePayload(item.payload || item.buffer);
  if (error && !item.record?.noResponse) item.record?.reject?.(error);
  return true;
}

/** One physical MongoDB TCP/TLS connection. */
export class Connection extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.id = options.id;
    this.socketPath = options.socketPath || (typeof options.host === 'string' && options.host.startsWith('/') ? options.host : null);
    this.host = this.socketPath ? null : (options.host || '127.0.0.1');
    this.port = this.socketPath ? null : (Number(options.port) || 27017);
    this.address = options.address || (this.socketPath || `${this.host}:${this.port}`);
    this.tls = options.tls === true;
    this.socket = null;
    this.state = 'new';
    this.isReady = false;
    this.isDestroyed = false;
    this.generation = options.generation || 0;
    this.createdAt = Date.now();
    this.lastUsedAt = this.createdAt;
    this.hello = null;
    this.roundTripTimeMS = null;
    this.protocol = new WireProtocol({
      maxMessageSizeBytes: options.maxMessageSizeBytes || 64 * MiB,
      maxBsonObjectSize: options.maxBsonObjectSize || 16 * MiB,
      verifyChecksum: options.verifyChecksum === true,
      requireChecksum: options.requireChecksum === true,
      strictFlags: options.strictFlags === true || options.strict === true,
      maxSections: options.maxSections,
      maxSequenceDocuments: options.maxSequenceDocuments || options.maxWriteBatchSize,
      maxIdentifierDepth: options.maxIdentifierDepth,
      segmentedWire: options.segmentedWire !== false,
      segmentedThresholdBytes: options.segmentedThresholdBytes,
      maxWriteBatchSize: options.maxWriteBatchSize,
    });

    this._chunks = [];
    this._chunkHead = 0;
    this._chunkOffset = 0;
    this._bufferedBytes = 0;
    this._isDraining = false;
    this._headerScratch = Buffer.allocUnsafe(4);
    this._maxMessageSizeBytes = options.maxMessageSizeBytes || 64 * MiB;
    this._maxMessagesPerTick = Math.max(1, Number(options.maxMessagesPerTick) || 256);
    this._inboundHighWaterMark = Math.max(64 * KiB, Number(options.inboundHighWaterMark) || 16 * MiB);
    this._inboundLowWaterMark = Math.min(this._inboundHighWaterMark, Math.max(32 * KiB, Number(options.inboundLowWaterMark) || 8 * MiB));
    this._isPaused = false;
    this._inboundFrameLength = 0;
    this._inboundFrameReservation = null;

    this.pendingRequests = new Map();
    this._maxInFlight = Math.max(1, Number(options.maxInFlightPerConnection) || 10_000);
    this._connectPromise = null;
    this._outboundMaxBytes = Math.max(64 * KiB, Number(options.outboundHighWaterMarkBytes) || 8 * MiB);
    this._outboundMaxItems = Math.max(1, Number(options.outboundMaxItems) || 10_000);
    this._outbound = new BoundedDeque({
      name: `mongo-outbound:${this.address}:${this.id}`,
      maxItems: this._outboundMaxItems,
      maxBytes: this._outboundMaxBytes,
      sizeOf: (item) => payloadBytes(item?.payload || item?.buffer),
    });
    this._writeBlocked = false;
    this._maxWritesPerTick = Math.max(1, Number(options.maxWritesPerTick) || 256);
    this._memoryBudget = options.resourceBudget instanceof ResourceBudget ? options.resourceBudget : null;
  }

  connect(options = {}) {
    if (this.isReady && !this.isDestroyed) return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;
    if (this.isDestroyed || this.state === 'closed') return Promise.reject(new RawMongoConnectionError('Cannot connect a closed MongoDB connection', { server: this.address }));

    const connectDeadline = Deadline.from({
      timeoutMS: options.connectTimeoutMS ?? this.options.connectTimeoutMS ?? 10_000,
      signal: options.signal,
    });
    this.state = 'connecting';
    this._connectPromise = new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        connectDeadline.signal?.removeEventListener?.('abort', onAbort);
        fn(value);
      };
      const onAbort = () => {
        const error = new RawMongoAbortError('MongoDB connection aborted', { phase: this.state, server: this.address, delivery: 'notAdmitted' });
        finish(reject, error); this.destroy(error);
      };
      const fail = (error) => {
        const normalized = normalizeMongoError(error, { phase: this.state, server: this.address, delivery: 'notAdmitted', retryable: true });
        finish(reject, normalized); this.destroy(normalized);
      };
      const onConnected = async () => {
        try {
          this.state = 'handshaking';
          const handshakeStarted = now();
          const hello = await this.handshake({
            timeoutMS: options.handshakeTimeoutMS ?? this.options.handshakeTimeoutMS ?? 10_000,
            authTimeoutMS: options.authTimeoutMS ?? this.options.authTimeoutMS ?? 15_000,
            signal: connectDeadline.signal,
          });
          this.roundTripTimeMS = now() - handshakeStarted;
          this.hello = hello;
          this.state = 'ready'; this.isReady = true; this.lastUsedAt = Date.now();
          finish(resolve, this);
          this.emit('ready', { connectionId: this.id, server: this.address, hello, roundTripTimeMS: this.roundTripTimeMS });
        } catch (error) { fail(error); }
      };

      try {
        connectDeadline.throwIfExpired('connect');
        const socketOptions = this.socketPath
          ? { path: this.socketPath, ...this.options.socketOptions }
          : { host: this.host, port: this.port, ...this.options.socketOptions };
        if (this.tls) {
          const policyOptions = this.options.tlsPolicy?.connectOptions?.(this.host) || null;
          this.socket = tls.connect({
            ...socketOptions,
            ...(this.socketPath ? {} : { servername: this.options.servername || this.options.tlsOptions?.servername || this.host }),
            rejectUnauthorized: this.options.rejectUnauthorized ?? this.options.tlsOptions?.rejectUnauthorized ?? true,
            ...this.options.tlsOptions,
            ...(policyOptions || {}),
          }, onConnected);
        } else this.socket = net.connect(socketOptions, onConnected);
        this._attachSocketListeners(fail);
        this.socket.setKeepAlive(this.options.keepAlive !== false, Number(this.options.keepAliveInitialDelayMS) || 30_000);
        this.socket.setNoDelay(this.options.noDelay !== false);
        const remaining = connectDeadline.remainingMS();
        if (remaining > 0) {
          timer = setTimeout(() => fail(new RawMongoTimeoutError(`MongoDB connection timed out after ${remaining}ms`, { phase: 'connect', server: this.address })), remaining);
          timer.unref?.();
        }
        connectDeadline.signal?.addEventListener?.('abort', onAbort, { once: true });
      } catch (error) { fail(error); }
    }).finally(() => { if (!this.isReady) this._connectPromise = null; });
    this._connectPromise.catch(() => {});
    return this._connectPromise;
  }

  _attachSocketListeners(connectFailure) {
    this.socket.on('data', (chunk) => this._onData(chunk));
    this.socket.on('drain', () => this._onDrain());
    this.socket.on('error', (error) => {
      if (!this.isReady && typeof connectFailure === 'function') connectFailure(error);
      else this._onError(error);
    });
    this.socket.on('close', () => this._onClose());
    this.socket.on('timeout', () => this._onTimeout());
  }

  async handshake(options = {}) {
    const helloCommand = {
      hello: 1,
      helloOk: true,
      $db: 'admin',
      client: {
        application: this.options.appName ? { name: String(this.options.appName).slice(0, 128) } : undefined,
        driver: { name: 'rawnode-rawmongo', version: this.options.driverVersion || '1.1.0' },
        os: { type: process.platform, architecture: process.arch },
        platform: `Node.js ${process.version}`,
      },
      ...(this.options.loadBalanced ? { loadBalanced: true } : {}),
    };
    if (!helloCommand.client.application) delete helloCommand.client.application;
    const hello = await this.command(helloCommand, { timeoutMS: options.timeoutMS, signal: options.signal, phase: 'handshake', internal: true });
    if (!hello || hello.ok === 0) throw new RawMongoConnectionError(hello?.errmsg || 'MongoDB hello handshake failed', { phase: 'handshake', server: this.address, mongoCode: hello?.code });
    if (Number.isFinite(hello.maxMessageSizeBytes)) this._maxMessageSizeBytes = hello.maxMessageSizeBytes;
    this.protocol.negotiate(hello);
    if (this.options.auth) {
      this.state = 'authenticating';
      await authenticateConnection(this, {
        ...this.options.auth,
        mechanism: this.options.auth.mechanism || this.options.authMechanism,
        db: this.options.authSource || this.options.auth.authSource || 'admin',
      }, {
        authMechanism: this.options.authMechanism,
        authOptions: this.options.authOptions,
        authRegistry: this.options.authRegistry,
        authTimeoutMS: options.authTimeoutMS,
        timeoutMS: options.authTimeoutMS,
        signal: options.signal,
        tls: this.tls,
      });
    }
    return hello;
  }

  command(document, options = {}) {
    if (this.isDestroyed || !this.socket) return Promise.reject(new RawMongoConnectionError('Connection is closed', { server: this.address, phase: options.phase || 'command', delivery: 'notAdmitted' }));
    const allowed = this.isReady || ['handshaking','authenticating'].includes(this.state) || options.internal === true;
    if (!allowed) return Promise.reject(new RawMongoConnectionError(`Connection is not ready (state=${this.state})`, { server: this.address, phase: options.phase || 'command', delivery: 'notAdmitted' }));
    if (this.pendingRequests.size >= this._maxInFlight) {
      return Promise.reject(new RawMongoBackpressureError(`MongoDB connection in-flight limit ${this._maxInFlight} exceeded.`, {
        server: this.address,
        code: 'RAWMONGO_INFLIGHT_LIMIT',
        details: { pending: this.pendingRequests.size, maxInFlight: this._maxInFlight },
      }));
    }
    const deadline = Deadline.from(options);
    const explicitWireRequestId = options.wireRequestId ?? (Number.isInteger(options.requestId) ? options.requestId : null);
    let wireRequestId = explicitWireRequestId ?? this.protocol.nextRequestId();
    if (explicitWireRequestId != null && this.pendingRequests.has(wireRequestId)) {
      return Promise.reject(new RawMongoProtocolError(`Protocol: wire request id ${wireRequestId} is already pending`, {
        server: this.address,
        wireRequestId,
        delivery: 'notAdmitted',
      }));
    }
    while (explicitWireRequestId == null && this.pendingRequests.has(wireRequestId)) wireRequestId = this.protocol.nextRequestId();
    let payload;
    try {
      deadline.throwIfExpired(options.phase || 'command');
      payload = this.protocol.encode(document, { ...options, requestId: wireRequestId, wireRequestId });
    } catch (error) { return Promise.reject(normalizeMongoError(error, { wireRequestId, requestId: wireRequestId, server: this.address, delivery: 'notAdmitted' })); }

    return new Promise((resolve, reject) => {
      let settled = false; let timer = null; let abortHandler = null; let queueItem = null;
      const record = {
        wireRequestId, commandName: commandName(document), resolve: null, reject: null,
        lazyDocuments: options.lazyDocuments === true, delivery: 'queued', isWrite: options.isWrite === true,
        noResponse: options.moreToCome === true,
        multiResponse: options.multiResponse === true || options.exhaustAllowed === true,
        onResponse: typeof options.onResponse === 'function' ? options.onResponse : null,
      };
      const cleanup = () => {
        if (timer) clearTimeout(timer); timer = null;
        if (abortHandler) deadline.signal?.removeEventListener?.('abort', abortHandler); abortHandler = null;
        if (queueItem) queueItem.cancelled = true;
      };
      const settle = (fn, value) => {
        if (settled) return; settled = true; cleanup(); this.pendingRequests.delete(wireRequestId); fn(value);
      };
      record.resolve = (value) => settle(resolve, value);
      record.reject = (error) => settle(reject, normalizeMongoError(error, {
        wireRequestId, requestId: wireRequestId, server: this.address, commandName: record.commandName,
        delivery: record.delivery === 'written' ? (record.isWrite ? 'outcomeUnknown' : 'possiblyExecuted') : record.delivery,
      }));

      const timeoutMS = deadline.remainingMS() || Number(options.timeoutMS ?? options.socketTimeoutMS ?? 0) || 0;
      if (timeoutMS > 0) {
        timer = setTimeout(() => record.reject(timeoutError(`MongoDB command timed out after ${timeoutMS}ms`, {
          phase: options.phase || 'command', wireRequestId, requestId: wireRequestId, commandName: record.commandName,
          server: this.address, delivery: record.delivery === 'written' ? (record.isWrite ? 'outcomeUnknown' : 'possiblyExecuted') : record.delivery,
        })), timeoutMS);
        timer.unref?.();
      }
      if (deadline.signal) {
        abortHandler = () => record.reject(new RawMongoAbortError('MongoDB command aborted', {
          phase: options.phase || 'command', wireRequestId, requestId: wireRequestId, commandName: record.commandName,
          server: this.address, delivery: record.delivery === 'written' ? (record.isWrite ? 'outcomeUnknown' : 'possiblyExecuted') : record.delivery,
        }));
        deadline.signal.addEventListener('abort', abortHandler, { once: true });
      }

      try {
        const bytes = payloadBytes(payload);
        const reservation = this._memoryBudget?.reserve?.(bytes, `outbound:${record.commandName}`, {
          connectionId: this.id,
          wireRequestId,
        }, {
          phase: 'admission',
          code: 'RAWMONGO_OUTBOUND_MEMORY_BUDGET',
          details: { connectionId: this.id, server: this.address },
        }) || null;
        queueItem = { payload, buffer: payload, bytes, reservation, record, cancelled: false, flushed: false };
        this.pendingRequests.set(wireRequestId, record);
        this._admitWrite(queueItem);
      } catch (error) {
        queueItem?.reservation?.release?.();
        releasePayload(payload);
        record.reject(error);
      }
    });
  }

  _writeItem(item) {
    item.record.delivery = 'written';
    const flushed = writePayload(this.socket, item.payload || item.buffer, (error) => {
      settleOutboundItem(item, error || null);
    });
    this.lastUsedAt = Date.now();
    if (item.record.noResponse) this._resolveNoResponse(item);
    return flushed;
  }

  _admitWrite(item) {
    if (!this._writeBlocked && this._outbound.isEmpty) {
      const flushed = this._writeItem(item);
      if (!flushed) {
        this._writeBlocked = true;
        this.emit('backpressure', {
          connectionId: this.id,
          server: this.address,
          bytes: item.bytes,
          queuedBytes: this._outbound.bytes,
        });
      }
      return;
    }
    item.record.delivery = 'queued';
    const admitted = this._outbound.tryPush(item, { bytes: item.bytes });
    if (!admitted.accepted) {
      settleOutboundItem(item);
      throw new RawMongoBackpressureError('MongoDB outbound queue capacity exceeded', {
        server: this.address,
        details: {
          reason: admitted.reason,
          itemBytes: item.bytes,
          ...this._outbound.snapshot(),
        },
      });
    }
    this.emit('writeQueued', {
      connectionId: this.id,
      server: this.address,
      queuedItems: this._outbound.length,
      queuedBytes: this._outbound.bytes,
    });
  }

  _resolveNoResponse(item) {
    const record = item?.record;
    if (!record || !record.noResponse) return;
    record.delivery = 'acknowledged';
    record.resolve(Object.freeze({
      ok: 1,
      acknowledged: false,
      moreToCome: true,
      requestId: record.wireRequestId,
      responseTo: record.wireRequestId,
    }));
  }

  _onDrain() { this._writeBlocked = false; this._flushOutbound(); }
  _flushOutbound() {
    if (this.isDestroyed || !this.socket || this._writeBlocked) return;
    let written = 0;
    while (!this._outbound.isEmpty && written < this._maxWritesPerTick) {
      const entry = this._outbound.shiftEntry();
      const item = entry?.value;
      if (!item) continue;
      if (item.cancelled || !this.pendingRequests.has(item.record.wireRequestId)) {
        settleOutboundItem(item);
        continue;
      }
      written++;
      const flushed = this._writeItem(item);
      if (!flushed) { this._writeBlocked = true; break; }
    }
    if (!this._writeBlocked && !this._outbound.isEmpty && written >= this._maxWritesPerTick) {
      setImmediate(() => this._flushOutbound());
    }
  }

  _ensureInboundFrameReservation() {
    if (this._bufferedBytes < 4) return null;
    const messageLength = this._peekInt32LE();
    if (messageLength < 20 || messageLength > this._maxMessageSizeBytes) {
      throw new RawMongoProtocolError(`Protocol: invalid message length ${messageLength}`, { server: this.address });
    }
    if (this._inboundFrameReservation && this._inboundFrameLength === messageLength) return messageLength;
    if (this._inboundFrameReservation) {
      // A changing header before the prior frame was consumed indicates reader
      // corruption; never silently transfer a reservation to another frame.
      throw new RawMongoProtocolError('Protocol: inbound frame changed before its reservation was released.', {
        server: this.address,
        details: { previous: this._inboundFrameLength, current: messageLength },
      });
    }
    this._inboundFrameLength = messageLength;
    this._inboundFrameReservation = this._memoryBudget?.reserve?.(
      messageLength,
      'inbound-frame',
      { connectionId: this.id, server: this.address },
      {
        code: 'RAWMONGO_INBOUND_FRAME_BUDGET',
        phase: 'inboundAdmission',
        delivery: 'possiblyExecuted',
        details: { connectionId: this.id, server: this.address, messageLength },
      },
    ) || null;
    return messageLength;
  }

  _releaseInboundFrame() {
    this._inboundFrameReservation?.release?.();
    this._inboundFrameReservation = null;
    this._inboundFrameLength = 0;
  }

  _updateInboundFlowControl() {
    if (this.isDestroyed || !this.socket) return;
    let frameLength = this._inboundFrameLength;
    if (!frameLength && this._bufferedBytes >= 4) {
      try { frameLength = this._ensureInboundFrameReservation(); }
      catch (error) { this.destroy(error); return; }
    }
    // Never pause an incomplete admitted frame. Doing so can deadlock when a
    // legal MongoDB response is larger than the ordinary high-water mark.
    const incompleteAdmittedFrame = frameLength > 0 && this._bufferedBytes < frameLength;
    const shouldPause = !incompleteAdmittedFrame && this._bufferedBytes >= this._inboundHighWaterMark;
    if (shouldPause && !this._isPaused) { this._isPaused = true; this.socket.pause(); }
    else if (this._isPaused && (incompleteAdmittedFrame || this._bufferedBytes <= this._inboundLowWaterMark)) {
      this._isPaused = false;
      this.socket.resume();
    }
  }

  _onData(chunk) {
    if (this.isDestroyed || !chunk?.length) return;
    this._chunks.push(chunk);
    this._bufferedBytes += chunk.length;
    try { this._ensureInboundFrameReservation(); }
    catch (error) { this.destroy(error); return; }
    this._updateInboundFlowControl();
    if (!this._isDraining) { this._isDraining = true; this._drainIncoming(); }
  }

  _drainIncoming() {
    if (this.isDestroyed) { this._isDraining = false; return; }
    let processed = 0;
    while (processed < this._maxMessagesPerTick) {
      if (this._bufferedBytes < 4) break;
      let messageLength;
      try { messageLength = this._ensureInboundFrameReservation(); }
      catch (error) { this.destroy(error); return; }
      if (this._bufferedBytes < messageLength) break;
      processed++;
      try {
        const message = this.protocol.decodeFromReader(this, messageLength, {
          verifyChecksum: this.options.verifyChecksum === true,
          requireChecksum: this.options.requireChecksum === true,
          strictFlags: this.options.strictFlags === true || this.options.strict === true,
        });
        const request = this.pendingRequests.get(message.responseTo);
        if (!request) {
          this.emit('orphanResponse', { connectionId: this.id, server: this.address, responseTo: message.responseTo });
          continue;
        }
        if (!request.lazyDocuments) this.protocol.materializeCursorBatches(message);
        if (message.ok === 0) {
          request.reject(new RawMongoCommandError(message.errmsg || message.codeName || 'MongoDB command failed', {
            mongoCode: message.code, codeName: message.codeName, labels: message.errorLabels, details: message,
            commandName: request.commandName, wireRequestId: message.responseTo, requestId: message.responseTo,
            server: this.address, delivery: 'serverRejected',
          }));
          continue;
        }

        const moreToCome = (message.flags & OP_MSG_FLAGS.MORE_TO_COME) !== 0;
        if (moreToCome && !request.multiResponse) {
          request.reject(new RawMongoProtocolError('Protocol: server returned MORE_TO_COME for a single-response operation.', {
            server: this.address,
            wireRequestId: message.responseTo,
            commandName: request.commandName,
            delivery: 'possiblyExecuted',
          }));
          continue;
        }
        if (request.multiResponse) {
          try { request.onResponse?.(message); } catch (error) { request.reject(error); continue; }
          this.emit('commandResponse', { connectionId: this.id, server: this.address, responseTo: message.responseTo, moreToCome, message });
          if (moreToCome) continue;
        }
        request.delivery = 'acknowledged';
        request.resolve(message);
      } catch (error) {
        this.destroy(error);
        return;
      } finally {
        this._releaseInboundFrame();
      }
    }
    if (this.isDestroyed) { this._isDraining = false; return; }
    this._updateInboundFlowControl();
    if (processed === this._maxMessagesPerTick && this._bufferedBytes >= 4) {
      setImmediate(() => this._drainIncoming());
      return;
    }
    this._isDraining = false;
  }

  _normalizeReadState() {
    let head = this._chunkHead; let offset = this._chunkOffset;
    while (head < this._chunks.length) {
      const chunk = this._chunks[head];
      if (chunk && offset < chunk.length) break;
      this._chunks[head] = null; head++; offset = 0;
    }
    if (head >= this._chunks.length) { this._chunks = []; this._chunkHead = 0; this._chunkOffset = 0; return; }
    if (head > 64 && head > (this._chunks.length >> 1)) { this._chunks = this._chunks.slice(head); this._chunkHead = 0; this._chunkOffset = offset; return; }
    this._chunkHead = head; this._chunkOffset = offset;
  }
  _assertReadable(length) { if (!Number.isSafeInteger(length) || length < 0 || length > this._bufferedBytes) throw new RawMongoProtocolError(`Protocol: attempted to read ${length} bytes with ${this._bufferedBytes} buffered`); }
  _peekInt32LE() {
    this._assertReadable(4); this._normalizeReadState();
    const chunk = this._chunks[this._chunkHead]; const offset = this._chunkOffset;
    if (offset + 4 <= chunk.length) return chunk.readInt32LE(offset);
    this._peekCopyInto(this._headerScratch, 4); return this._headerScratch.readInt32LE(0);
  }
  _peekCopyInto(target, length) {
    let head = this._chunkHead; let sourceOffset = this._chunkOffset; let targetOffset = 0; let remaining = length;
    while (remaining > 0) { const chunk = this._chunks[head]; const available = chunk.length - sourceOffset; const take = Math.min(available, remaining); chunk.copy(target, targetOffset, sourceOffset, sourceOffset + take); targetOffset += take; remaining -= take; head++; sourceOffset = 0; }
  }
  peekInt32LE() { return this._peekInt32LE(); }
  readInt32LE() { const value = this._peekInt32LE(); this._consumeBytes(4); return value; }
  readUInt32LE() { this._assertReadable(4); this._normalizeReadState(); const chunk = this._chunks[this._chunkHead]; const offset = this._chunkOffset; if (offset + 4 <= chunk.length) { const value = chunk.readUInt32LE(offset); this._consumeBytes(4); return value; } this._peekCopyInto(this._headerScratch, 4); const value = this._headerScratch.readUInt32LE(0); this._consumeBytes(4); return value; }
  readUInt8() { this._assertReadable(1); this._normalizeReadState(); const chunk = this._chunks[this._chunkHead]; const value = chunk[this._chunkOffset]; this._consumeBytes(1); return value; }
  readBytes(length) { return this._readBytes(length); }
  skip(length) { this._consumeBytes(length); }
  skipCString(maxBytes) {
    let remaining = Math.min(maxBytes, this._bufferedBytes); let skipped = 0;
    while (remaining > 0) {
      this._normalizeReadState(); const chunk = this._chunks[this._chunkHead]; const offset = this._chunkOffset; const take = Math.min(remaining, chunk.length - offset); const index = chunk.indexOf(0, offset);
      if (index !== -1 && index < offset + take) { const length = index - offset + 1; this._consumeBytes(length); return skipped + length; }
      this._consumeBytes(take); skipped += take; remaining -= take;
    }
    throw new RawMongoProtocolError('Protocol: unterminated CString');
  }
  _readBytes(length) {
    this._assertReadable(length); this._normalizeReadState();
    const first = this._chunks[this._chunkHead]; const available = first.length - this._chunkOffset;
    if (length <= available) { const output = first.subarray(this._chunkOffset, this._chunkOffset + length); this._consumeBytes(length); return output; }
    const parts = []; let remaining = length; let head = this._chunkHead; let offset = this._chunkOffset;
    while (remaining > 0) { const chunk = this._chunks[head]; const take = Math.min(remaining, chunk.length - offset); parts.push(chunk.subarray(offset, offset + take)); remaining -= take; head++; offset = 0; }
    this._consumeBytes(length); return { __iovec: 1, parts, length };
  }
  _consumeBytes(length) {
    this._assertReadable(length); this._bufferedBytes -= length;
    let remaining = length; let head = this._chunkHead; let offset = this._chunkOffset;
    while (remaining > 0) { const chunk = this._chunks[head]; const available = chunk.length - offset; if (remaining < available) { offset += remaining; remaining = 0; break; } remaining -= available; this._chunks[head] = null; head++; offset = 0; }
    this._chunkHead = head; this._chunkOffset = offset; this._normalizeReadState();
  }

  _onError(error) { safeEmit(this, 'error', error); this.destroy(error); }
  _onClose() { this.destroy(new RawMongoConnectionError('MongoDB socket closed', { server: this.address, delivery: 'possiblyExecuted' })); }
  _onTimeout() { this.destroy(new RawMongoTimeoutError('MongoDB socket timeout', { phase: 'socket', server: this.address, delivery: 'possiblyExecuted' })); }
  destroy(error = null) {
    if (this.isDestroyed) return;
    this.isDestroyed = true; this.isReady = false; this.state = 'closed';
    const failure = error || new RawMongoConnectionError('MongoDB connection closed', { server: this.address });
    for (const request of this.pendingRequests.values()) request.reject(failure);
    this.pendingRequests.clear();
    this._outbound.clear((item) => { item.cancelled = true; settleOutboundItem(item); });
    this._writeBlocked = false;
    this._inboundFrameReservation?.release?.();
    this._inboundFrameReservation = null;
    this._inboundFrameLength = 0;
    this._chunks = []; this._chunkHead = 0; this._chunkOffset = 0; this._bufferedBytes = 0; this._isDraining = false; this._isPaused = false;
    const socket = this.socket; this.socket = null;
    try { void this.protocol?.close?.(); } catch {}
    if (socket && !socket.destroyed) socket.destroy();
    this.emit('close', { connectionId: this.id, server: this.address, error: failure });
  }
  snapshot() {
    return { id: this.id, server: this.address, state: this.state, ready: this.isReady, destroyed: this.isDestroyed, generation: this.generation, pending: this.pendingRequests.size, maxInFlight: this._maxInFlight, outboundItems: this._outbound.length, outboundBytes: this._outbound.bytes, inboundBytes: this._bufferedBytes, inboundFrameLength: this._inboundFrameLength || null, paused: this._isPaused, memoryBudget: this._memoryBudget?.snapshot?.() || null, roundTripTimeMS: this.roundTripTimeMS, createdAt: this.createdAt, lastUsedAt: this.lastUsedAt };
  }
  async [Symbol.asyncDispose]() { this.destroy(); }
}

/** Bounded, abortable, generation-aware LIFO pool with FIFO waiters. */
export class ConnectionPool extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.socketPath = options.socketPath || (typeof options.host === 'string' && options.host.startsWith('/') ? options.host : null);
    this.host = this.socketPath ? null : (options.host || '127.0.0.1');
    this.port = this.socketPath ? null : (Number(options.port) || 27017);
    this.address = options.address || (this.socketPath || `${this.host}:${this.port}`);
    const min = Number(options.minPoolSize ?? options.minSize ?? 1); const max = Number(options.maxPoolSize ?? options.maxSize ?? 10);
    this.minPoolSize = Math.max(0, Math.trunc(Number.isFinite(min) ? min : 1));
    this.maxPoolSize = Math.max(1, Math.trunc(Number.isFinite(max) ? max : 10));
    this.minPoolSize = Math.min(this.minPoolSize, this.maxPoolSize);
    this.maxConnecting = Math.max(1, Math.min(this.maxPoolSize, Number(options.maxConnecting) || 2));
    this.waitQueueTimeoutMS = Math.max(0, Number(options.waitQueueTimeoutMS ?? options.waitQueueTimeoutMs ?? 5000) || 0);
    this.maxIdleTimeMS = Math.max(0, Number(options.maxIdleTimeMS ?? options.maxIdleTimeMs ?? 0) || 0);
    this.maxWaitQueueSize = Math.max(1, Number(options.maxWaitQueueSize) || 100_000);
    this.available = [];
    this.inUse = new Set();
    this.waitQueue = new WaitQueue({ maxItems: this.maxWaitQueueSize });
    this.connectionId = 0;
    this.closed = false;
    this.draining = false;
    this.ready = false;
    this.state = 'idle';
    this.connecting = 0;
    this.generation = 0;
    this.resourceBudget = options.resourceBudget instanceof ResourceBudget
      ? options.resourceBudget
      : options.resourceBudgets?.child?.(`pool:${this.address}`, options.poolMemoryLimitBytes || options.clientMemoryLimitBytes);
    this.metrics = options.metrics || null;
    this._idlePruneTimer = null;
    this._connectPromise = null;
    this._closePromise = null;
    this._drainResolvers = new Set();
    this.hello = null;
    this.emit('connectionPoolCreated', this.snapshot());
  }

  connect(options = {}) {
    if (this.ready && !this.closed) return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;
    if (this.closed || this.draining) return Promise.reject(new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address }));
    this.state = 'connecting';
    this._connectPromise = (async () => {
      const initial = Math.max(1, this.minPoolSize);
      const connections = await Promise.all(Array.from({ length: Math.min(initial, this.maxConnecting) }, () => this._createConnection(options)));
      this.available.push(...connections);
      this.hello = connections[0]?.hello || null; this.ready = true; this.state = 'ready'; this._scheduleIdlePrune();
      this.emit('ready', this.snapshot()); this.emit('connectionPoolReady', this.snapshot());
      this._ensureMinimum();
      return this;
    })().catch((error) => { this.state = 'failed'; this._connectPromise = null; throw error; });
    this._connectPromise.catch(() => {});
    return this._connectPromise;
  }

  async acquire(options = {}) {
    if (this.closed || this.draining) throw new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address });
    if (!this.ready && this._connectPromise) await this._connectPromise;
    const waitQueueTimeoutMS = options.waitQueueTimeoutMS ?? options.waitQueueTimeoutMs ?? this.waitQueueTimeoutMS;
    const suppliedDeadline = options.deadline instanceof Deadline ? options.deadline : null;
    const operationTimeoutMS = Number(options.timeoutMS ?? options.timeoutMs ?? 0);
    const queueTimeoutMS = Number(waitQueueTimeoutMS ?? 0);
    const effectiveTimeoutMS = operationTimeoutMS > 0 && queueTimeoutMS > 0
      ? Math.min(operationTimeoutMS, queueTimeoutMS)
      : operationTimeoutMS > 0 ? operationTimeoutMS : queueTimeoutMS;
    const deadline = suppliedDeadline
      ? (queueTimeoutMS > 0 ? suppliedDeadline.cap(queueTimeoutMS) : suppliedDeadline)
      : Deadline.from({ ...options, timeoutMS: effectiveTimeoutMS });
    deadline.throwIfExpired('poolCheckout');
    const startedAt = now();
    const available = this._takeAvailable();
    if (available) return this._checkout(available, startedAt);
    if (this._canCreate()) {
      try { return this._checkout(await this._createConnection(deadline.phaseOptions('connect')), startedAt); }
      catch (error) { this.metrics?.recordPool?.('checkoutFailures'); throw normalizeMongoError(error, { server: this.address, retryable: true, phase: 'poolCheckout' }); }
    }
    return this._enqueueAcquire(startedAt, { ...options, deadline });
  }

  release(connection) {
    if (!connection) return;
    this.inUse.delete(connection); this.metrics?.recordPool?.('checkedIn'); this.emit('connectionCheckedIn', { connectionId: connection.id, server: this.address, pool: this.snapshot() });
    if (this.closed || this.draining || connection.isDestroyed || connection.generation !== this.generation) {
      connection.destroy();
      this._notifyDrainWaiters();
      this._drainWaitQueue();
      this._ensureMinimum();
      return;
    }
    connection.lastUsedAt = Date.now();
    const waiter = this._shiftLiveWaiter();
    if (waiter) this._resolveWaiter(waiter, connection);
    else this.available.push(connection);
    this._drainWaitQueue(); this._ensureMinimum();
  }

  clear(error = null) {
    if (this.closed) return;
    this.generation++;
    const failure = error || new RawMongoConnectionError('MongoDB pool cleared', { server: this.address, retryable: true });
    for (const connection of this.available.splice(0)) connection.destroy(failure);
    for (const connection of this.inUse) connection._stale = true;
    this.emit('connectionPoolCleared', { server: this.address, generation: this.generation, error: failure });
    this._ensureMinimum(); this._drainWaitQueue();
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.closed) return Promise.resolve(this.snapshot());
    this.draining = true;
    this.ready = false;
    this.state = 'draining';
    this.generation++;
    if (this._idlePruneTimer) clearTimeout(this._idlePruneTimer);
    this._idlePruneTimer = null;
    const timeoutMS = Math.max(0, Number(options.timeoutMS ?? options.drainTimeoutMS ?? 10_000) || 0);
    const force = options.force !== false;
    const error = new RawMongoPoolClosedError('Pool is draining', { server: this.address });
    for (const waiter of this.waitQueue.drain()) this._rejectWaiter(waiter, error);
    for (const connection of this.available.splice(0)) connection.destroy(error);

    this._closePromise = (async () => {
      if (this.inUse.size > 0 && timeoutMS > 0) {
        await Promise.race([
          new Promise((resolve) => this._drainResolvers.add(resolve)),
          new Promise((resolve) => { const timer = setTimeout(resolve, timeoutMS); timer.unref?.(); }),
        ]);
      }
      if (this.inUse.size > 0 && force) {
        const forced = new RawMongoPoolClosedError('Pool drain deadline exceeded; forcing checked-out connections closed.', {
          server: this.address,
          details: { inUse: this.inUse.size, timeoutMS },
        });
        for (const connection of this.inUse) connection.destroy(forced);
      }
      this.inUse.clear();
      this.closed = true;
      this.draining = false;
      this.state = 'closed';
      this._notifyDrainWaiters();
      this.emit('close', this.snapshot());
      this.emit('connectionPoolClosed', this.snapshot());
      return this.snapshot();
    })();
    return this._closePromise;
  }

  _notifyDrainWaiters() {
    if (this.inUse.size > 0) return;
    for (const resolve of this._drainResolvers) resolve();
    this._drainResolvers.clear();
  }

  snapshot() {
    return { host: this.host, port: this.port, socketPath: this.socketPath, address: this.address, state: this.state, minPoolSize: this.minPoolSize, maxPoolSize: this.maxPoolSize, maxConnecting: this.maxConnecting, available: this.available.length, inUse: this.inUse.size, connecting: this.connecting, pending: this.waitQueue.count((waiter) => !waiter.done), waitQueue: this.waitQueue.snapshot(), closed: this.closed, draining: this.draining, ready: this.ready, generation: this.generation, memoryBudget: this.resourceBudget?.snapshot?.() || null, hello: this.hello ? { maxWireVersion: this.hello.maxWireVersion, minWireVersion: this.hello.minWireVersion, isWritablePrimary: this.hello.isWritablePrimary, secondary: this.hello.secondary, msg: this.hello.msg } : null };
  }
  health() { const snapshot = this.snapshot(); return { ok: !this.closed && this.ready, saturated: snapshot.inUse + snapshot.connecting >= snapshot.maxPoolSize && snapshot.available === 0, ...snapshot }; }

  _checkout(connection, startedAt) {
    if (!connection || connection.isDestroyed || connection.generation !== this.generation) throw new RawMongoConnectionError('Attempted to check out a stale MongoDB connection', { server: this.address, phase: 'poolCheckout' });
    this.inUse.add(connection); connection.lastUsedAt = Date.now(); const waitMs = now() - startedAt;
    this.metrics?.recordPool?.('checkedOut'); this.metrics?.recordPool?.('checkoutMs', waitMs);
    this.emit('connectionCheckedOut', { connectionId: connection.id, server: this.address, waitMs, pool: this.snapshot() }); return connection;
  }
  _takeAvailable() {
    while (this.available.length) { const connection = this.available.pop(); if (!connection || connection.isDestroyed || connection.generation !== this.generation) { connection?.destroy(); continue; } if (this._isIdleExpired(connection) && this._totalConnections() > this.minPoolSize) { connection.destroy(); continue; } return connection; }
    return null;
  }
  _isIdleExpired(connection) { return this.maxIdleTimeMS > 0 && connection.lastUsedAt && Date.now() - connection.lastUsedAt > this.maxIdleTimeMS; }
  _totalConnections() { return this.available.length + this.inUse.size + this.connecting; }
  _canCreate() { return !this.closed && !this.draining && this.connecting < this.maxConnecting && this._totalConnections() < this.maxPoolSize; }

  _enqueueAcquire(startedAt, options = {}) {
    if (this.waitQueue.length >= this.maxWaitQueueSize) return Promise.reject(new RawMongoPoolTimeoutError('MongoDB pool wait queue capacity exceeded', { server: this.address, details: this.snapshot() }));
    const deadline = options.deadline instanceof Deadline ? options.deadline : Deadline.from(options, this.waitQueueTimeoutMS);
    return new Promise((resolve, reject) => {
      const waiter = { startedAt, resolve, reject, deadline, timer: null, abortHandler: null, done: false };
      const remaining = deadline.remainingMS();
      if (deadline.signal?.aborted) {
        this._rejectWaiter(waiter, new RawMongoAbortError('Connection pool checkout aborted', { phase: 'poolCheckout', server: this.address, delivery: 'notAdmitted' }));
        return;
      }
      if (deadline.finite && remaining <= 0) {
        this._rejectWaiter(waiter, new RawMongoPoolTimeoutError('Connection pool wait queue deadline expired', { server: this.address, details: this.snapshot() }));
        return;
      }
      if (remaining > 0) {
        waiter.timer = setTimeout(() => {
          this._removeWaiter(waiter);
          this.metrics?.recordPool?.('waitQueueTimeouts');
          this._rejectWaiter(waiter, new RawMongoPoolTimeoutError(`Connection pool wait queue timeout after ${remaining}ms`, { server: this.address, details: this.snapshot() }));
        }, remaining);
      }
      if (deadline.signal) { waiter.abortHandler = () => { this._removeWaiter(waiter); this._rejectWaiter(waiter, new RawMongoAbortError('Connection pool checkout aborted', { phase: 'poolCheckout', server: this.address, delivery: 'notAdmitted' })); }; deadline.signal.addEventListener('abort', waiter.abortHandler, { once: true }); }
      if (!this.waitQueue.enqueue(waiter)) {
        this._rejectWaiter(waiter, new RawMongoPoolTimeoutError('MongoDB pool wait queue capacity exceeded', { server: this.address, details: this.snapshot() }));
        return;
      }
      this.emit('connectionCheckoutQueued', { server: this.address, pending: this.waitQueue.length, pool: this.snapshot() }); this._drainWaitQueue();
    });
  }
  _cleanupWaiter(waiter) { if (waiter.timer) clearTimeout(waiter.timer); if (waiter.abortHandler) waiter.deadline.signal?.removeEventListener?.('abort', waiter.abortHandler); waiter.timer = null; waiter.abortHandler = null; }
  _shiftLiveWaiter() { while (this.waitQueue.length) { const waiter = this.waitQueue.dequeue(); if (waiter && !waiter.done) return waiter; } return null; }
  _removeWaiter(waiter) { this.waitQueue.remove(waiter); }
  _resolveWaiter(waiter, connection) { if (!waiter || waiter.done) return; waiter.done = true; this._cleanupWaiter(waiter); try { waiter.resolve(this._checkout(connection, waiter.startedAt)); } catch (error) { waiter.reject(error); } }
  _rejectWaiter(waiter, error) { if (!waiter || waiter.done) return; waiter.done = true; this._cleanupWaiter(waiter); waiter.reject(error); }
  _drainWaitQueue() {
    if (this.closed || this.draining || !this.waitQueue.length) return;
    while (this.waitQueue.length) {
      const waiter = this._shiftLiveWaiter(); if (!waiter) return;
      try { waiter.deadline.throwIfExpired('poolCheckout'); } catch (error) { this._rejectWaiter(waiter, error); continue; }
      const connection = this._takeAvailable(); if (connection) { this._resolveWaiter(waiter, connection); continue; }
      if (this._canCreate()) { this._createConnection(waiter.deadline.phaseOptions('connect')).then((created) => {
        if (this.closed || created.isDestroyed) {
          created.destroy();
          this._rejectWaiter(waiter, new RawMongoPoolClosedError('Pool closed while creating a connection', { server: this.address }));
        } else if (waiter.done) {
          created.lastUsedAt = Date.now();
          this.available.push(created);
        } else this._resolveWaiter(waiter, created);
        this._drainWaitQueue();
      }).catch((error) => { this.metrics?.recordPool?.('checkoutFailures'); this._rejectWaiter(waiter, normalizeMongoError(error, { server: this.address, retryable: true })); this._drainWaitQueue(); }); continue; }
      this.waitQueue.prepend(waiter); return;
    }
  }

  async _createConnection(options = {}) {
    if (this.closed || this.draining) throw new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address });
    this.connecting++; const id = this.connectionId++;
    const connection = new Connection({ ...this.options, resourceBudget: this.resourceBudget, id, host: this.host, port: this.port, socketPath: this.socketPath, address: this.address, generation: this.generation });
    connection.on('close', () => { this.inUse.delete(connection); this._notifyDrainWaiters(); const index = this.available.indexOf(connection); if (index >= 0) this.available.splice(index, 1); this.metrics?.recordPool?.('closed'); this.emit('connectionClosed', { connectionId: connection.id, server: this.address, pool: this.snapshot() }); this._drainWaitQueue(); this._ensureMinimum(); });
    connection.on('error', (error) => safeEmit(this, 'error', error));
    connection.on('connectionError', (error) => this.emit('connectionError', error));
    connection.on('backpressure', (info) => this.emit('connectionBackpressure', info));
    connection.on('writeQueued', (info) => this.emit('connectionWriteQueued', info));
    try {
      this.emit('connectionCreated', { connectionId: id, server: this.address, pool: this.snapshot() });
      await connection.connect(options); this.hello ||= connection.hello; this.metrics?.recordPool?.('created');
      this.emit('connectionReady', { connectionId: id, server: this.address, roundTripTimeMS: connection.roundTripTimeMS, pool: this.snapshot() });
      return connection;
    } catch (error) { connection.destroy(error); throw new RawMongoConnectionError(error?.message || 'Connection creation failed', { cause: error, server: this.address, phase: error?.phase || 'connect' }); }
    finally { this.connecting--; }
  }
  _ensureMinimum() {
    if (this.closed || this.draining || !this.ready) return;
    while (this._totalConnections() < this.minPoolSize && this._canCreate()) this._createConnection().then((connection) => { if (this.closed) connection.destroy(); else this.available.push(connection); this._drainWaitQueue(); }).catch((error) => safeEmit(this, 'error', error));
  }
  _scheduleIdlePrune() {
    if (this.maxIdleTimeMS <= 0 || this.closed) return;
    if (this._idlePruneTimer) clearTimeout(this._idlePruneTimer);
    this._idlePruneTimer = setTimeout(() => { this._pruneIdle(); this._scheduleIdlePrune(); }, Math.max(1000, Math.min(this.maxIdleTimeMS, 30_000))); this._idlePruneTimer.unref?.();
  }
  _pruneIdle() {
    if (this.closed || this.maxIdleTimeMS <= 0) return;
    const keep = [];
    for (const connection of this.available) { if (keep.length + this.inUse.size < this.minPoolSize || !this._isIdleExpired(connection)) keep.push(connection); else connection.destroy(); }
    this.available = keep; this._ensureMinimum();
  }
  async [Symbol.asyncDispose]() { await this.close(); }
}
