'use strict';
// src/redis/core/connection.js
import net from 'node:net';
import tls from 'node:tls';
import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { RespParser } from './parser.js';
import { encodeCommandParts } from '../utils/encoders.js';
import { CommandEnvelope } from '../dispatch/CommandEnvelope.js';
import { normalizeRedisOptions } from '../config/options.js';
import { RawNodeRedisError, wrapRedisError } from '../public/errors.js';

const STATUS = Object.freeze({
  WAIT: 'wait',
  RESOLVING: 'resolving',
  CONNECTING: 'connecting',
  TLS_CONNECTING: 'tls_connecting',
  BOOTSTRAPPING: 'bootstrapping',
  AUTHENTICATING: 'authenticating',
  SELECTING: 'selecting',
  CONFIGURING: 'configuring',
  READY: 'ready',
  CLOSING: 'closing',
  CLOSED: 'closed',
  RECONNECTING: 'reconnecting',
  ENDED: 'ended',
});

const DEFAULT_OPTIONS = Object.freeze({
  host: '127.0.0.1',
  port: 6379,
  path: undefined,
  family: undefined,
  localAddress: undefined,

  keepAlive: true,
  keepAliveDelay: 5_000,
  noDelay: true,

  connectTimeout: 10_000,
  socketTimeout: 0,
  idleTimeout: 0,
  closeTimeout: 2_000,

  retryStrategy: (times) => Math.min(times * 100, 3_000),
  reconnectJitter: true,
  reconnectJitterRatio: 0.15,
  maxReconnectAttempts: Infinity,
  autoReconnect: true,

  maxOfflineQueue: 1_000,
  maxOfflineQueueBytes: 64 * 1024 * 1024,
  offlineQueueStrategy: 'error',
  failFastWhenOffline: false,

  batchThreshold: 16 * 1024,
  maxWriteBatchBytes: 64 * 1024 * 1024,
  maxWriteBatchParts: 65_536,
  flushBudgetParts: 8_192,

  parserOptions: undefined,
  writeOnly: false,
  clientReplyOff: false,
  unrefTimers: false,
});

const CMD_CLIENT_REPLY_OFF = Buffer.from('*3\r\n$6\r\nCLIENT\r\n$5\r\nREPLY\r\n$3\r\nOFF\r\n');

export class RedisConnectionError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisConnectionError',
      code: options.code || 'REDIS_CONNECTION_ERROR',
    });
  }
}

function now() {
  return Date.now();
}

function positiveInt(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(options = {}) {
  const normalized = normalizeRedisOptions(options);
  const merged = { ...DEFAULT_OPTIONS, ...normalized };

  merged.port = positiveInt(merged.port, DEFAULT_OPTIONS.port, 1);
  merged.keepAliveDelay = positiveInt(merged.keepAliveDelay, DEFAULT_OPTIONS.keepAliveDelay, 0);
  merged.connectTimeout = positiveInt(merged.connectTimeout, DEFAULT_OPTIONS.connectTimeout, 0);
  merged.socketTimeout = positiveInt(merged.socketTimeout, DEFAULT_OPTIONS.socketTimeout, 0);
  merged.idleTimeout = positiveInt(merged.idleTimeout, DEFAULT_OPTIONS.idleTimeout, 0);
  merged.closeTimeout = positiveInt(merged.closeTimeout, DEFAULT_OPTIONS.closeTimeout, 0);
  merged.maxOfflineQueue = positiveInt(merged.maxOfflineQueue, DEFAULT_OPTIONS.maxOfflineQueue, 0);
  merged.maxOfflineQueueBytes = positiveInt(merged.maxOfflineQueueBytes, DEFAULT_OPTIONS.maxOfflineQueueBytes, 0);
  merged.batchThreshold = positiveInt(merged.batchThreshold, DEFAULT_OPTIONS.batchThreshold, 1);
  merged.maxWriteBatchBytes = positiveInt(merged.maxWriteBatchBytes, DEFAULT_OPTIONS.maxWriteBatchBytes, 1);
  merged.maxWriteBatchParts = positiveInt(merged.maxWriteBatchParts, DEFAULT_OPTIONS.maxWriteBatchParts, 1);
  merged.flushBudgetParts = positiveInt(merged.flushBudgetParts, DEFAULT_OPTIONS.flushBudgetParts, 1);

  const attempts = Number(merged.maxReconnectAttempts);
  merged.maxReconnectAttempts = Number.isFinite(attempts) ? Math.max(0, Math.floor(attempts)) : Infinity;
  merged.reconnectJitterRatio = Number.isFinite(Number(merged.reconnectJitterRatio))
    ? Math.max(0, Number(merged.reconnectJitterRatio))
    : DEFAULT_OPTIONS.reconnectJitterRatio;

  if (!['error', 'drop-oldest', 'drop-newest'].includes(merged.offlineQueueStrategy)) {
    merged.offlineQueueStrategy = DEFAULT_OPTIONS.offlineQueueStrategy;
  }

  merged.parserOptions = {
    ...(merged.parser || {}),
    ...(merged.parserOptions || {}),
    protocol: merged.protocol === 3 ? 'RESP3' : 'RESP2',
  };

  return merged;
}

function createMetrics() {
  return {
    createdAt: now(),
    connectedAt: 0,
    readyAt: 0,
    lastActivityAt: 0,
    connects: 0,
    reconnects: 0,
    disconnects: 0,
    ends: 0,
    errors: 0,
    timeouts: 0,
    bytesRead: 0,
    bytesWritten: 0,
    chunksRead: 0,
    chunksWritten: 0,
    batchesFlushed: 0,
    backpressureCount: 0,
    drains: 0,
    offlineQueued: 0,
    offlineDropped: 0,
    offlineRejected: 0,
    onlineQueued: 0,
    queueOverflow: 0,
    parserErrors: 0,
    responses: 0,
    writeOnlyBytesDrained: 0,
    envelopesCommitted: 0,
    envelopesWritten: 0,
    envelopesRejected: 0,
    bootstrapCommands: 0,
    bootstrapFailures: 0,
    lastError: null,
  };
}

function cloneMetrics(m, status) {
  const t = now();
  return {
    ...m,
    status,
    uptimeMs: t - m.createdAt,
    connectedForMs: m.connectedAt ? t - m.connectedAt : 0,
    readyForMs: m.readyAt ? t - m.readyAt : 0,
    idleForMs: m.lastActivityAt ? t - m.lastActivityAt : 0,
  };
}

function normalizeError(error, code = 'REDIS_CONNECTION_ERROR', status = undefined, options = {}) {
  if (error instanceof RedisConnectionError) return error;
  return new RedisConnectionError(error?.message || String(error), {
    ...options,
    code: error?.code || code,
    status,
    cause: error,
  });
}

function byteLengthOf(chunks) {
  if (Array.isArray(chunks)) {
    let bytes = 0;
    for (const chunk of chunks) bytes += chunk?.length || 0;
    return bytes;
  }
  return chunks?.length || 0;
}

function partCountOf(chunks) {
  return Array.isArray(chunks) ? chunks.length : 1;
}

function assertWritableChunks(chunks) {
  if (Buffer.isBuffer(chunks) || chunks instanceof Uint8Array) return;
  if (Array.isArray(chunks) && chunks.length > 0) {
    for (const chunk of chunks) {
      if (!Buffer.isBuffer(chunk) && !(chunk instanceof Uint8Array)) {
        throw new TypeError('RedisConnection expects Buffer, Uint8Array, or an array of those values.');
      }
    }
    return;
  }
  throw new TypeError('RedisConnection expects Buffer, Uint8Array, or an array of those values.');
}

function toBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

function normalizeChunks(chunks) {
  if (Array.isArray(chunks)) return chunks.map(toBuffer);
  return [toBuffer(chunks)];
}

function applyJitter(delay, options) {
  if (!options.reconnectJitter || delay <= 0 || !options.reconnectJitterRatio) return delay;
  const spread = delay * options.reconnectJitterRatio;
  return Math.max(0, Math.floor(delay + ((Math.random() * spread * 2) - spread)));
}

function isUnsupportedBootstrapError(error) {
  const message = String(error?.message || error || '');
  return /unknown command|unsupported|syntax error|wrong number of arguments|NOPERM/i.test(message);
}

function mapToObject(value) {
  if (value instanceof Map) {
    const out = Object.create(null);
    for (const [key, item] of value) {
      const name = Buffer.isBuffer(key) ? key.toString('utf8') : String(key);
      out[name] = Buffer.isBuffer(item) ? item.toString('utf8') : item;
    }
    return out;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value };
  return value;
}

export class RedisConnection extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);
    this.socket = null;
    this.status = STATUS.WAIT;
    this.writeOnly = this.options.writeOnly === true;
    this.parserOptions = this.options.parserOptions;
    this.parser = new RespParser(this.parserOptions);

    this.offlineQueue = [];
    this.offlineQueueBytes = 0;

    this.writeBatch = [];
    this.batchOffset = 0;
    this.batchBytes = 0;
    this.batchParts = 0;
    this.batchScheduled = false;
    this._needDrain = false;

    this._socketId = 0;
    this._manualClose = false;
    this._destroyed = false;
    this._reconnectAttempts = 0;
    this._connectTimer = null;
    this._reconnectTimer = null;
    this._bootstrap = null;
    this._capabilities = Object.create(null);
    this._metrics = createMetrics();

    this.connect = this.connect.bind(this);
    this._flushNextTick = this._flushBatch.bind(this);
  }

  isReady() {
    return this.status === STATUS.READY;
  }

  isConnecting() {
    return [
      STATUS.RESOLVING,
      STATUS.CONNECTING,
      STATUS.TLS_CONNECTING,
      STATUS.BOOTSTRAPPING,
      STATUS.AUTHENTICATING,
      STATUS.SELECTING,
      STATUS.CONFIGURING,
      STATUS.RECONNECTING,
    ].includes(this.status);
  }

  isClosed() {
    return this.status === STATUS.CLOSED || this.status === STATUS.ENDED;
  }

  isWritable() {
    return this.isReady() && !!this.socket && !this.socket.destroyed && !this._needDrain;
  }

  endpoint() {
    return Object.freeze({
      host: this.options.host,
      port: this.options.port,
      path: this.options.path,
      tls: !!this.options.tls,
    });
  }

  capabilities() {
    return Object.freeze({
      protocol: this.options.protocol,
      tls: !!this.options.tls,
      authenticated: !!this.options.password,
      database: this.options.database,
      writeOnly: this.writeOnly,
      ...this._capabilities,
    });
  }

  connect() {
    if (this.status === STATUS.READY || this.isConnecting()) return this;
    if (this.status === STATUS.CLOSING) return this;

    this._manualClose = false;
    this._destroyed = false;
    this._clearReconnectTimer();
    this._openSocket();
    return this;
  }

  connectAsync({ timeoutMs } = {}) {
    if (this.isReady()) return Promise.resolve(this);
    this.connect();

    const limit = positiveInt(timeoutMs, this.options.connectTimeout || 0, 0);
    return new Promise((resolve, reject) => {
      let timer = null;
      let settled = false;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onReady);
        this.off('error', onError);
        this.off('disconnect', onDisconnect);
      };
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      };
      const onReady = () => finish(resolve, this);
      const onError = (error) => {
        if (this.status === STATUS.RECONNECTING) return;
        finish(reject, error);
      };
      const onDisconnect = ({ error } = {}) => {
        if (this.status === STATUS.RECONNECTING) return;
        finish(reject, error || new RedisConnectionError('Redis disconnected before becoming ready.', {
          code: 'REDIS_CONNECT_DISCONNECT',
          status: this.status,
        }));
      };

      this.once('ready', onReady);
      this.once('error', onError);
      this.once('disconnect', onDisconnect);

      if (limit > 0) {
        timer = setTimeout(() => finish(reject, new RedisConnectionError(`Redis connect timeout after ${limit}ms.`, {
          code: 'REDIS_CONNECT_TIMEOUT',
          status: this.status,
        })), limit);
        this._maybeUnref(timer);
      }
    });
  }

  /**
   * Tracked submission API used by RawNodeRedis. The envelope owns the command
   * tickets and is only committed immediately before its first socket write.
   */
  submit(envelope) {
    if (!(envelope instanceof CommandEnvelope)) {
      throw new TypeError('RedisConnection.submit(envelope) expects a CommandEnvelope.');
    }

    try {
      assertWritableChunks(envelope.chunks);
    } catch (error) {
      const wrapped = normalizeError(error, 'REDIS_INVALID_WRITE', this.status, { delivery: 'not_admitted' });
      envelope.reject(wrapped, 'not_admitted');
      this._emitError(wrapped);
      return { accepted: false, status: 'rejected', error: wrapped, envelopeId: envelope.id };
    }

    if (this._destroyed || this.status === STATUS.CLOSING || this.status === STATUS.CLOSED) {
      const error = new RedisConnectionError('Redis connection is closed.', {
        code: 'REDIS_CONNECTION_CLOSED',
        status: this.status,
        delivery: 'not_admitted',
      });
      envelope.reject(error, 'not_admitted');
      return { accepted: false, status: 'rejected', error, envelopeId: envelope.id };
    }

    if (!this.isReady()) return this._admitOffline(envelope);
    return this._admitOnline(envelope);
  }

  /**
   * Compatibility write API. It intentionally keeps the historical boolean:
   * false means offline-queued, rejected, or currently backpressured.
   */
  write(chunks) {
    const envelope = new CommandEnvelope(chunks, [], { commandCount: 0, atomic: true });
    const receipt = this.submit(envelope);
    return receipt.accepted === true && receipt.status !== 'queued-offline' && this._needDrain === false;
  }

  whenWritable({ timeoutMs = 0, signal } = {}) {
    if (this.isWritable()) return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      let timer = null;
      let abortHandler = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('ready', onWritable);
        this.off('drain', onWritable);
        this.off('close', onClose);
        if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      };
      const onWritable = () => {
        if (!this.isWritable()) return;
        cleanup();
        resolve(this);
      };
      const onClose = () => {
        cleanup();
        reject(new RedisConnectionError('Redis connection closed while waiting for writability.', {
          code: 'REDIS_CONNECTION_CLOSED',
        }));
      };
      this.on('ready', onWritable);
      this.on('drain', onWritable);
      this.on('close', onClose);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          cleanup();
          reject(new RedisConnectionError(`Timed out waiting for Redis socket writability after ${timeoutMs}ms.`, {
            code: 'REDIS_WRITABLE_TIMEOUT',
          }));
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      if (signal) {
        abortHandler = () => {
          cleanup();
          reject(new RedisConnectionError('Waiting for Redis socket writability was aborted.', {
            code: 'REDIS_COMMAND_ABORTED',
          }));
        };
        if (signal.aborted) abortHandler();
        else signal.addEventListener('abort', abortHandler, { once: true });
      }
    });
  }

  drain({ timeoutMs = this.options.closeTimeout, signal } = {}) {
    if (this.batchParts === 0 && !this._needDrain) return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      let timer = null;
      let abortHandler = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('batch:empty', onEmpty);
        this.off('disconnect', onDisconnect);
        if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      };
      const onEmpty = () => {
        cleanup();
        resolve(this);
      };
      const onDisconnect = ({ error } = {}) => {
        cleanup();
        reject(error || new RedisConnectionError('Redis disconnected while draining.', {
          code: 'REDIS_DRAIN_DISCONNECT',
        }));
      };
      this.on('batch:empty', onEmpty);
      this.on('disconnect', onDisconnect);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          cleanup();
          reject(new RedisConnectionError(`Redis drain timeout after ${timeoutMs}ms.`, {
            code: 'REDIS_DRAIN_TIMEOUT',
          }));
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      if (signal) {
        abortHandler = () => {
          cleanup();
          reject(new RedisConnectionError('Redis drain aborted.', { code: 'REDIS_COMMAND_ABORTED' }));
        };
        if (signal.aborted) abortHandler();
        else signal.addEventListener('abort', abortHandler, { once: true });
      }
      this._flushBatch();
    });
  }

  async close({ timeoutMs = this.options.closeTimeout, drain = true } = {}) {
    if (this.status === STATUS.CLOSED) return;
    this._manualClose = true;
    this._clearReconnectTimer();
    this._clearConnectTimer();

    if (drain && this.isReady()) {
      try { await this.drain({ timeoutMs }); } catch {}
    }

    const socket = this.socket;
    if (!socket || socket.destroyed) {
      this._rejectOffline(new RedisConnectionError('Redis connection closed before queued commands were written.', {
        code: 'REDIS_CONNECTION_CLOSED',
        delivery: 'not_written',
      }));
      this._setStatus(STATUS.CLOSED);
      return;
    }

    this._setStatus(STATUS.CLOSING);
    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        socket.off('close', finish);
        socket.off('error', finish);
        resolve();
      };
      socket.once('close', finish);
      socket.once('error', finish);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          try { socket.destroy(); } catch {}
          finish();
        }, timeoutMs);
        this._maybeUnref(timer);
      }
      try { socket.end(); } catch { finish(); }
    });

    this.socket = null;
    this._rejectOffline(new RedisConnectionError('Redis connection closed before queued commands were written.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'not_written',
    }));
    this._clearOnlineBatch(new RedisConnectionError('Redis connection closed during a write batch.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'possibly_written',
    }));
    this._resetParser();
    this._setStatus(STATUS.CLOSED);
    this.emit('close');
  }

  disconnect() {
    this._manualClose = true;
    this._destroyed = true;
    this._clearReconnectTimer();
    this._clearConnectTimer();
    const socket = this.socket;
    this.socket = null;
    if (socket && !socket.destroyed) {
      try { socket.destroy(); } catch {}
    }
    const error = new RedisConnectionError('Redis connection was disconnected.', {
      code: 'REDIS_CONNECTION_CLOSED',
      delivery: 'possibly_written',
    });
    this._rejectOffline(error, 'not_written');
    this._clearOnlineBatch(error);
    this._resetParser();
    this._setStatus(STATUS.CLOSED);
    this.emit('close');
  }

  destroy() {
    this.disconnect();
  }

  setEndpoint(endpoint = {}, { reconnect = false, reason = 'endpoint-change' } = {}) {
    const next = normalizeRedisOptions({ ...this.options, ...endpoint, autoConnect: false, lazyConnect: true });
    this.options.host = next.host;
    this.options.port = next.port;
    this.options.path = next.path;
    this.options.tls = next.tls;
    this.options.username = next.username;
    this.options.password = next.password;
    this.options.database = next.database;
    this.options.db = next.database;
    this.options.name = next.name;
    this.emit('endpoint', this.endpoint());

    if (reconnect) this.reconnect({ reason });
    return this;
  }

  reconnect({ reason = 'manual-reconnect' } = {}) {
    if (this._destroyed || this.status === STATUS.CLOSING) return this;
    this._manualClose = false;
    this._clearConnectTimer();
    this._clearReconnectTimer();

    const previousStatus = this.status;
    const socket = this.socket;
    this.socket = null;
    const error = new RedisConnectionError(`Redis connection restarted (${reason}).`, {
      code: 'REDIS_CONNECTION_RESTARTED',
      status: previousStatus,
      delivery: 'possibly_written',
      ambiguous: true,
      details: { reason },
    });

    this._clearOnlineBatch(error);
    this._resetParser();
    this.emit('disconnect', {
      hadError: false,
      intentional: true,
      reason,
      status: previousStatus,
      error,
    });

    if (socket && !socket.destroyed) {
      try { socket.destroy(); } catch {}
    }

    this._setStatus(STATUS.WAIT);
    this.connect();
    return this;
  }

  metrics() {
    return cloneMetrics(this._metrics, this.status);
  }

  resetMetrics() {
    this._metrics = createMetrics();
    return this;
  }

  snapshot() {
    return {
      status: this.status,
      endpoint: this.endpoint(),
      writeOnly: this.writeOnly,
      hasSocket: !!this.socket,
      socketDestroyed: !!this.socket?.destroyed,
      needDrain: this._needDrain,
      reconnectAttempts: this._reconnectAttempts,
      offlineQueueLength: this.offlineQueue.length,
      offlineQueueBytes: this.offlineQueueBytes,
      writeBatchEnvelopes: Math.max(0, this.writeBatch.length - this.batchOffset),
      writeBatchParts: this.batchParts,
      writeBatchBytes: this.batchBytes,
      batchScheduled: this.batchScheduled,
      bootstrap: this._bootstrap ? {
        index: this._bootstrap.index,
        commandCount: this._bootstrap.commands.length,
        current: this._bootstrap.current?.name,
      } : null,
      parser: this.parser?.snapshot?.() || { enabled: !!this.parser },
      capabilities: this.capabilities(),
      metrics: this.metrics(),
    };
  }

  health() {
    let status = 'ok';
    if (this.isClosed()) status = 'closed';
    else if (this.isConnecting()) status = 'connecting';
    else if (this._needDrain) status = 'backpressure';
    else if (this.offlineQueue.length > 0) status = 'queued';
    else if (!this.isReady()) status = 'not_ready';

    const offlineRatio = this.options.maxOfflineQueueBytes > 0
      ? this.offlineQueueBytes / this.options.maxOfflineQueueBytes
      : 0;

    return {
      status,
      connectionStatus: this.status,
      ready: this.isReady(),
      backpressure: this._needDrain,
      offlineQueueLength: this.offlineQueue.length,
      offlineQueueBytes: this.offlineQueueBytes,
      offlineQueuePressureRatio: offlineRatio,
      writeBatchBytes: this.batchBytes,
      writeBatchParts: this.batchParts,
      reconnectAttempts: this._reconnectAttempts,
      endpoint: this.endpoint(),
      lastError: this._metrics.lastError,
    };
  }

  setStatus(status) {
    this._setStatus(status);
  }

  _openSocket() {
    this._socketId++;
    const socketId = this._socketId;
    this._resetParser();
    this._bootstrap = null;
    this._setStatus(this.options.tls ? STATUS.TLS_CONNECTING : STATUS.CONNECTING);

    const base = this.options.path
      ? { path: this.options.path }
      : {
          host: this.options.host,
          port: this.options.port,
          family: this.options.family,
          localAddress: this.options.localAddress,
        };

    let socket;
    if (this.options.tls) {
      const { enabled, ...tlsOptions } = this.options.tls;
      void enabled;
      socket = tls.connect({ ...base, ...tlsOptions });
    } else {
      socket = net.createConnection(base);
    }
    this.socket = socket;

    if (this.options.keepAlive) socket.setKeepAlive(true, this.options.keepAliveDelay);
    if (this.options.noDelay) socket.setNoDelay(true);
    const timeout = this.options.socketTimeout || this.options.idleTimeout;
    if (timeout > 0) socket.setTimeout(timeout);
    this._armConnectTimer(socket, socketId);

    const connectedEvent = this.options.tls ? 'secureConnect' : 'connect';
    socket.once(connectedEvent, () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleSocketConnected(socket, socketId);
    });

    socket.on('data', (chunk) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleData(chunk);
    });
    socket.on('drain', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleDrain();
    });
    socket.on('timeout', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.timeouts++;
      const error = new RedisConnectionError('Redis socket timeout.', {
        code: 'REDIS_SOCKET_TIMEOUT',
        status: this.status,
        fatal: true,
      });
      this._emitError(error);
      try { socket.destroy(error); } catch {}
    });
    socket.on('error', (error) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._emitError(normalizeError(error, error?.code || 'REDIS_SOCKET_ERROR', this.status, { fatal: true }));
    });
    socket.on('end', () => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.ends++;
      this.emit('end');
    });
    socket.on('close', (hadError) => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._handleClose(hadError);
    });
  }

  _handleSocketConnected(socket, socketId) {
    if (!this._isCurrentSocket(socket, socketId)) return;
    this._clearConnectTimer();
    this._metrics.connects++;
    this._metrics.connectedAt = now();
    this._metrics.lastActivityAt = this._metrics.connectedAt;
    this._reconnectAttempts = 0;
    this.emit('connect', this.endpoint());
    this._startBootstrap();
  }

  _buildBootstrapCommands() {
    const commands = [];
    const bootstrap = this.options.bootstrap || {};

    if (this.options.protocol === 3 && bootstrap.hello !== false) {
      const args = ['HELLO', '3'];
      if (this.options.password) {
        args.push('AUTH', this.options.username || 'default', this.options.password);
      }
      if (this.options.name) args.push('SETNAME', this.options.name);
      commands.push({ name: 'HELLO', args, status: STATUS.BOOTSTRAPPING, capture: 'hello' });
    } else {
      if (this.options.password) {
        const args = this.options.username
          ? ['AUTH', this.options.username, this.options.password]
          : ['AUTH', this.options.password];
        commands.push({ name: 'AUTH', args, status: STATUS.AUTHENTICATING });
      }
      if (this.options.name) {
        commands.push({ name: 'CLIENT SETNAME', args: ['CLIENT', 'SETNAME', this.options.name], status: STATUS.CONFIGURING });
      }
    }

    if (this.options.database > 0) {
      commands.push({ name: 'SELECT', args: ['SELECT', String(this.options.database)], status: STATUS.SELECTING });
    }

    if (bootstrap.setInfo !== false) {
      const name = this.options.clientInfo?.libraryName;
      const version = this.options.clientInfo?.libraryVersion;
      if (name) commands.push({ name: 'CLIENT SETINFO LIB-NAME', args: ['CLIENT', 'SETINFO', 'LIB-NAME', name], status: STATUS.CONFIGURING, optional: true });
      if (version) commands.push({ name: 'CLIENT SETINFO LIB-VER', args: ['CLIENT', 'SETINFO', 'LIB-VER', version], status: STATUS.CONFIGURING, optional: true });
    }

    if (this.options.readOnly === true) {
      commands.push({ name: 'READONLY', args: ['READONLY'], status: STATUS.CONFIGURING });
    }

    if (this.options.tracking?.enabled === true) {
      const args = ['CLIENT', 'TRACKING', 'ON'];
      const mode = String(this.options.tracking.mode || '').toUpperCase();
      if (mode === 'OPTIN' || mode === 'OPTOUT') args.push(mode);
      if (this.options.tracking.noloop !== false) args.push('NOLOOP');
      for (const prefix of this.options.tracking.prefixes || []) args.push('PREFIX', prefix);
      commands.push({ name: 'CLIENT TRACKING', args, status: STATUS.CONFIGURING, optional: this.options.tracking.required !== true });
    }

    for (const item of bootstrap.commands || []) {
      const args = Array.isArray(item) ? item : item?.args;
      if (!Array.isArray(args) || !args.length) continue;
      commands.push({
        name: String(item?.name || args[0]),
        args,
        status: STATUS.CONFIGURING,
        optional: item?.optional === true,
      });
    }

    return commands;
  }

  _startBootstrap() {
    const commands = this._buildBootstrapCommands();
    this._bootstrap = { commands, index: 0, current: null };
    if (!commands.length) {
      this._finishBootstrap();
      return;
    }
    this._sendNextBootstrapCommand();
  }

  _sendNextBootstrapCommand() {
    const state = this._bootstrap;
    if (!state || state.index >= state.commands.length) {
      this._finishBootstrap();
      return;
    }

    const command = state.commands[state.index];
    state.current = command;
    this._setStatus(command.status || STATUS.BOOTSTRAPPING);

    try {
      const parts = encodeCommandParts(command.args);
      this._rawWrite(parts);
      this._metrics.bootstrapCommands++;
      this.emit('bootstrap:command', { name: command.name, index: state.index });
    } catch (error) {
      this._failBootstrap(error, command);
    }
  }

  _consumeBootstrapReply(reply) {
    const state = this._bootstrap;
    const command = state?.current;
    if (!state || !command) return false;

    if (reply instanceof Error) {
      if (command.optional && this.options.bootstrap?.ignoreUnsupported !== false && isUnsupportedBootstrapError(reply)) {
        this.emit('bootstrap:warning', { name: command.name, error: reply });
        state.index++;
        state.current = null;
        this._sendNextBootstrapCommand();
        return true;
      }
      this._failBootstrap(reply, command);
      return true;
    }

    if (command.capture === 'hello') {
      const hello = mapToObject(reply);
      if (hello && typeof hello === 'object') {
        this._capabilities.server = hello.server;
        this._capabilities.serverVersion = hello.version;
        this._capabilities.serverProtocol = Number(hello.proto || this.options.protocol);
        this._capabilities.serverId = hello.id;
        this._capabilities.mode = hello.mode;
        this._capabilities.role = hello.role;
      }
    }

    this.emit('bootstrap:reply', { name: command.name, reply });
    state.index++;
    state.current = null;
    this._sendNextBootstrapCommand();
    return true;
  }

  _finishBootstrap() {
    if (this.options.clientReplyOff === true) {
      try { this._rawWrite(CMD_CLIENT_REPLY_OFF); }
      catch (error) {
        this._failBootstrap(error, { name: 'CLIENT REPLY OFF' });
        return;
      }
    }

    if (this.writeOnly) this.parser = null;
    this._bootstrap = null;
    this._setStatus(STATUS.READY);
    this._metrics.readyAt = now();
    this.emit('ready');
    this._flushOfflineQueue();
  }

  _failBootstrap(error, command) {
    this._metrics.bootstrapFailures++;
    const wrapped = new RedisConnectionError(`Redis bootstrap failed during ${command?.name || 'configuration'}: ${error?.message || error}`, {
      code: 'REDIS_BOOTSTRAP_FAILED',
      status: this.status,
      fatal: true,
      cause: error,
      details: { command: command?.name },
    });
    this._emitError(wrapped);
    try { this.socket?.destroy(wrapped); } catch {}
  }

  _handleData(chunk) {
    this._metrics.bytesRead += chunk.length;
    this._metrics.chunksRead++;
    this._metrics.lastActivityAt = now();

    if (!this.parser) {
      this._metrics.writeOnlyBytesDrained += chunk.length;
      return;
    }

    try {
      const messages = this.parser.process(chunk);
      if (!messages.length) return;

      const application = [];
      for (const message of messages) {
        if (this._bootstrap) {
          this._consumeBootstrapReply(message);
        } else {
          application.push(message);
        }
      }

      if (application.length) {
        this._metrics.responses += application.length;
        this.emit('response', application);
      }
    } catch (error) {
      this._metrics.parserErrors++;
      if (error?.fatal) {
        try { this.parser?.reset?.({ keepMetrics: true }); } catch {}
      }
      const wrapped = normalizeError(error, error?.code || 'REDIS_PARSER_ERROR', this.status, { fatal: true });
      this._emitError(wrapped);
      try { this.socket?.destroy(wrapped); } catch {}
    }
  }

  _rawWrite(chunks) {
    const socket = this.socket;
    if (!socket || socket.destroyed) {
      throw new RedisConnectionError('Redis socket is not available.', {
        code: 'REDIS_SOCKET_NOT_AVAILABLE',
        status: this.status,
      });
    }
    const parts = normalizeChunks(chunks);
    socket.cork();
    try {
      for (const part of parts) {
        socket.write(part);
        this._metrics.bytesWritten += part.length;
        this._metrics.chunksWritten++;
      }
    } finally {
      socket.uncork();
    }
    this._metrics.lastActivityAt = now();
  }

  _admitOffline(envelope) {
    if (this.options.failFastWhenOffline) {
      const error = new RedisConnectionError('Redis connection is not ready.', {
        code: 'REDIS_NOT_READY',
        status: this.status,
        delivery: 'not_admitted',
      });
      envelope.reject(error, 'not_admitted');
      this._metrics.offlineRejected++;
      return { accepted: false, status: 'rejected', error, envelopeId: envelope.id };
    }

    const bytes = envelope.bytes;
    const overCount = this.offlineQueue.length >= this.options.maxOfflineQueue;
    const overBytes = this.offlineQueueBytes + bytes > this.options.maxOfflineQueueBytes;
    if (overCount || overBytes) return this._handleOfflineOverflow(envelope, overCount, overBytes);

    envelope.markOffline();
    this.offlineQueue.push(envelope);
    this.offlineQueueBytes += bytes;
    this._metrics.offlineQueued++;
    this.emit('envelope:offline', envelope);
    return { accepted: true, status: 'queued-offline', queued: true, envelopeId: envelope.id };
  }

  _handleOfflineOverflow(envelope, overflowCount, overflowBytes) {
    this._metrics.queueOverflow++;
    const strategy = this.options.offlineQueueStrategy;
    const info = {
      strategy,
      overflowCount,
      overflowBytes,
      queued: this.offlineQueue.length,
      queuedBytes: this.offlineQueueBytes,
      incomingBytes: envelope.bytes,
      envelopeId: envelope.id,
    };
    this.emit('queue:overflow', info);

    if (strategy === 'drop-oldest') {
      while (this.offlineQueue.length && (
        this.offlineQueue.length >= this.options.maxOfflineQueue ||
        this.offlineQueueBytes + envelope.bytes > this.options.maxOfflineQueueBytes
      )) {
        const dropped = this.offlineQueue.shift();
        this.offlineQueueBytes -= dropped.bytes;
        this._metrics.offlineDropped++;
        const error = new RedisConnectionError('Redis offline queue dropped the oldest command.', {
          code: 'REDIS_OFFLINE_QUEUE_DROPPED',
          status: this.status,
          delivery: 'not_written',
        });
        dropped.drop(error, 'not_written');
        this.emit('envelope:dropped', dropped);
      }

      if (
        this.offlineQueue.length < this.options.maxOfflineQueue &&
        this.offlineQueueBytes + envelope.bytes <= this.options.maxOfflineQueueBytes
      ) {
        envelope.markOffline();
        this.offlineQueue.push(envelope);
        this.offlineQueueBytes += envelope.bytes;
        this._metrics.offlineQueued++;
        return { accepted: true, status: 'queued-offline', queued: true, droppedOldest: true, envelopeId: envelope.id };
      }
    }

    const code = strategy === 'drop-newest' ? 'REDIS_OFFLINE_QUEUE_DROPPED' : 'REDIS_OFFLINE_QUEUE_OVERFLOW';
    const error = new RedisConnectionError(
      strategy === 'drop-newest'
        ? 'Redis offline queue dropped the newest command.'
        : 'Redis offline queue limit exceeded.',
      {
        code,
        status: this.status,
        delivery: 'not_admitted',
        fatal: false,
        details: info,
      },
    );
    envelope.drop(error, 'not_admitted');
    this._metrics.offlineDropped++;
    this._metrics.offlineRejected++;
    this._metrics.envelopesRejected++;
    this.emit('envelope:dropped', envelope);
    if (strategy === 'error') this._emitError(error);
    return { accepted: false, status: 'dropped', error, envelopeId: envelope.id };
  }

  _flushOfflineQueue() {
    if (!this.isReady() || !this.offlineQueue.length) return;
    const queued = this.offlineQueue;
    this.offlineQueue = [];
    this.offlineQueueBytes = 0;
    for (const envelope of queued) {
      if (envelope.abandoned) {
        envelope.commit();
        continue;
      }
      this._admitOnline(envelope);
    }
    this._flushBatch();
  }

  _admitOnline(envelope) {
    if (envelope.abandoned) {
      envelope.commit();
      return { accepted: false, status: 'expired', envelopeId: envelope.id };
    }

    if (
      this.batchParts > 0 &&
      (
        this.batchBytes + envelope.bytes > this.options.maxWriteBatchBytes ||
        this.batchParts + envelope.parts > this.options.maxWriteBatchParts
      )
    ) {
      this._flushBatch();
    }

    const chunks = normalizeChunks(envelope.chunks);
    this.writeBatch.push({ envelope, chunks, partIndex: 0, committed: false });
    this.batchBytes += envelope.bytes;
    this.batchParts += chunks.length;
    this._metrics.onlineQueued++;
    this.emit('envelope:admitted', envelope);

    if (this.batchBytes >= this.options.batchThreshold || this.batchParts >= this.options.maxWriteBatchParts) {
      this._flushBatch();
    } else if (!this.batchScheduled) {
      this.batchScheduled = true;
      process.nextTick(this._flushNextTick);
    }

    return {
      accepted: true,
      status: 'accepted',
      queued: false,
      backpressured: this._needDrain,
      envelopeId: envelope.id,
    };
  }

  _flushBatch() {
    this.batchScheduled = false;
    if (!this.isReady()) return;
    const socket = this.socket;
    if (!socket || socket.destroyed || this._needDrain) return;
    if (this.batchOffset >= this.writeBatch.length) {
      this._resetOnlineBatchStorage();
      return;
    }

    let writtenBytes = 0;
    let writtenParts = 0;
    const budget = this.options.flushBudgetParts;
    let fatalError = null;

    socket.cork();
    try {
      while (this.batchOffset < this.writeBatch.length && writtenParts < budget && !this._needDrain) {
        const entry = this.writeBatch[this.batchOffset];
        const envelope = entry.envelope;

        if (!entry.committed) {
          if (!envelope.commit()) {
            this._removeRemainingEntry(entry);
            this.batchOffset++;
            continue;
          }
          entry.committed = true;
          this._metrics.envelopesCommitted++;
          this.emit('envelope:committed', envelope);
        }

        while (entry.partIndex < entry.chunks.length && writtenParts < budget) {
          const chunk = entry.chunks[entry.partIndex];
          if (entry.partIndex === 0) envelope.markWriteStarted();
          let ok;
          try {
            ok = socket.write(chunk);
          } catch (error) {
            fatalError = normalizeError(error, 'REDIS_COMMAND_WRITE_FAILED', this.status, {
              fatal: true,
              delivery: 'possibly_written',
            });
            break;
          }

          entry.partIndex++;
          writtenParts++;
          writtenBytes += chunk.length;
          this.batchParts--;
          this.batchBytes -= chunk.length;

          if (!ok) {
            this._enterBackpressure();
            break;
          }
        }

        if (fatalError) break;

        if (entry.partIndex >= entry.chunks.length) {
          envelope.markWritten();
          envelope.release();
          entry.chunks = null;
          this._metrics.envelopesWritten++;
          this.emit('envelope:written', envelope);
          this.batchOffset++;
        }
      }
    } finally {
      socket.uncork();
    }

    if (writtenParts > 0) {
      this._metrics.bytesWritten += writtenBytes;
      this._metrics.chunksWritten += writtenParts;
      this._metrics.batchesFlushed++;
      this._metrics.lastActivityAt = now();
      this.emit('batch:flushed', {
        bytes: writtenBytes,
        chunks: writtenParts,
        remainingBytes: this.batchBytes,
        remainingParts: this.batchParts,
      });
    }

    if (fatalError) {
      this._emitError(fatalError);
      try { socket.destroy(fatalError); } catch {}
      return;
    }

    if (this.batchOffset >= this.writeBatch.length) {
      this._resetOnlineBatchStorage();
      this.emit('batch:empty');
      return;
    }

    if (this.batchOffset > 64) {
      this.writeBatch = this.writeBatch.slice(this.batchOffset);
      this.batchOffset = 0;
    }

    if (!this._needDrain && !this.batchScheduled) {
      this.batchScheduled = true;
      process.nextTick(this._flushNextTick);
    }
  }

  _removeRemainingEntry(entry) {
    const remaining = entry.chunks ? entry.chunks.slice(entry.partIndex) : [];
    for (const chunk of remaining) {
      this.batchBytes -= chunk.length;
      this.batchParts--;
    }
    entry.chunks = null;
  }

  _handleDrain() {
    this._needDrain = false;
    this._metrics.drains++;
    this.emit('drain', { batchBytes: this.batchBytes, batchParts: this.batchParts });
    if (this.batchParts > 0) this._flushBatch();
    else this.emit('batch:empty');
  }

  _enterBackpressure() {
    if (this._needDrain) return;
    this._needDrain = true;
    this._metrics.backpressureCount++;
    this.emit('backpressure', { batchBytes: this.batchBytes, batchParts: this.batchParts });
  }

  _handleClose(hadError) {
    this._clearConnectTimer();
    const previousStatus = this.status;
    const wasManual = this._manualClose || previousStatus === STATUS.CLOSING || previousStatus === STATUS.CLOSED;
    this.socket = null;
    this._metrics.disconnects++;

    const error = new RedisConnectionError(
      hadError ? 'Redis socket closed with an error.' : 'Redis socket closed.',
      {
        code: hadError ? 'REDIS_SOCKET_CLOSED_WITH_ERROR' : 'REDIS_SOCKET_CLOSED',
        status: previousStatus,
        delivery: 'possibly_written',
        ambiguous: true,
      },
    );

    this._clearOnlineBatch(error);
    this._resetParser();
    this.emit('disconnect', { hadError, status: previousStatus, error });

    if (wasManual || this._destroyed || !this.options.autoReconnect) {
      this._rejectOffline(error, 'not_written');
      this._setStatus(STATUS.CLOSED);
      this.emit('close');
      return;
    }

    this._scheduleReconnect(error);
  }

  _scheduleReconnect(error) {
    const attempt = this._reconnectAttempts + 1;
    if (attempt > this.options.maxReconnectAttempts) {
      this._setStatus(STATUS.CLOSED);
      this._rejectOffline(error, 'not_written');
      this._emitError(new RedisConnectionError('Redis reconnect attempts were exhausted.', {
        code: 'REDIS_RECONNECT_EXHAUSTED',
        status: this.status,
        cause: error,
        fatal: true,
      }));
      return;
    }

    let delay = this.options.retryStrategy ? this.options.retryStrategy(attempt, error, this) : null;
    if (delay == null) {
      this._setStatus(STATUS.CLOSED);
      this._rejectOffline(error, 'not_written');
      return;
    }

    delay = applyJitter(positiveInt(delay, 0, 0), this.options);
    this._reconnectAttempts = attempt;
    this._metrics.reconnects++;
    this._setStatus(STATUS.RECONNECTING);
    const info = { delay, attempt, error };
    this.emit('reconnecting', info);
    this._clearReconnectTimer();
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this._manualClose || this._destroyed) return;
      this._openSocket();
    }, delay);
    this._maybeUnref(this._reconnectTimer);
  }

  _rejectOffline(error, delivery = 'not_written') {
    const queued = this.offlineQueue;
    this.offlineQueue = [];
    this.offlineQueueBytes = 0;
    for (const envelope of queued) {
      envelope.reject(error, delivery);
      this._metrics.envelopesRejected++;
    }
  }

  _clearOnlineBatch(error = null) {
    const fallback = error || new RedisConnectionError('Redis write batch was discarded.', {
      code: 'REDIS_WRITE_BATCH_DISCARDED',
      delivery: 'possibly_written',
      ambiguous: true,
    });

    for (let i = this.batchOffset; i < this.writeBatch.length; i++) {
      const entry = this.writeBatch[i];
      if (!entry?.envelope) continue;
      if (entry.committed || entry.partIndex > 0) {
        entry.envelope.markPossiblyWritten();
      } else {
        entry.envelope.reject(fallback, 'not_written');
        this._metrics.envelopesRejected++;
      }
    }
    this._resetOnlineBatchStorage();
  }

  _resetOnlineBatchStorage() {
    this.writeBatch.length = 0;
    this.batchOffset = 0;
    this.batchBytes = 0;
    this.batchParts = 0;
    this.batchScheduled = false;
    this._needDrain = false;
  }

  _resetParser() {
    this.parser = new RespParser(this.parserOptions);
  }

  _armConnectTimer(socket, socketId) {
    this._clearConnectTimer();
    const timeout = this.options.connectTimeout;
    if (!timeout) return;
    this._connectTimer = setTimeout(() => {
      if (!this._isCurrentSocket(socket, socketId)) return;
      this._metrics.timeouts++;
      const error = new RedisConnectionError(`Redis connect timeout after ${timeout}ms.`, {
        code: 'REDIS_CONNECT_TIMEOUT',
        status: this.status,
        fatal: true,
      });
      this._emitError(error);
      try { socket.destroy(error); } catch {}
    }, timeout);
    this._maybeUnref(this._connectTimer);
  }

  _clearConnectTimer() {
    if (this._connectTimer) clearTimeout(this._connectTimer);
    this._connectTimer = null;
  }

  _clearReconnectTimer() {
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
  }

  _maybeUnref(timer) {
    if (this.options.unrefTimers && timer && typeof timer.unref === 'function') timer.unref();
  }

  _isCurrentSocket(socket, socketId) {
    return this.socket === socket && this._socketId === socketId;
  }

  _setStatus(next) {
    if (this.status === next) return;
    const previous = this.status;
    this.status = next;
    this.emit('state', { previous, current: next });
  }

  _emitError(error) {
    const wrapped = wrapRedisError(error, { status: this.status });
    this._metrics.errors++;
    this._metrics.lastError = {
      name: wrapped.name,
      code: wrapped.code,
      message: wrapped.message,
      status: wrapped.status || this.status,
      at: Date.now(),
    };
    if (this.listenerCount('error') > 0) this.emit('error', wrapped);
    else this.emit('debug', { type: 'error', error: wrapped });
  }
}

export { STATUS as REDIS_CONNECTION_STATUS };
export default RedisConnection;
