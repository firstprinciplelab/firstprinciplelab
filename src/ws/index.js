
'use strict';
// src/ws/index.js

import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

import { handleUpgrade } from './core/handshake.js';
import { WebSocketConnection } from './core/connection.js';

import { SocketIOSkin } from './skins/events/index.js';
import { ExpressSkin } from './skins/router/index.js';
import { RealtimeIO } from './engine/RealtimeIO.js';
import { WebRTCSignalingHub } from './signaling/webrtc.js';
import { StunServer } from './ice/stun.js';

/**
 * RawNode WebSocket Public Entry Point
 * ---------------------------------------------------------------------------
 * This file is the stable public gateway for the RawNode WebSocket ecosystem.
 *
 * Responsibilities:
 * - expose stable public exports
 * - preserve backward-compatible exports
 * - provide a production-grade standalone WebSocketServer
 * - provide clean factories for framework/provider integration
 *
 * Non-responsibilities:
 * - Socket.IO-like namespace semantics: SocketIOSkin / RealtimeIO own that
 * - Express-style route semantics: ExpressSkin owns that
 * - WebRTC signaling: WebRTCSignalingHub owns that
 * - STUN/TURN: StunServer / future TurnServer own that
 */

export const RAWNODE_WEBSOCKET_VERSION = '2.0.0';

export const WEBSOCKET_EXPORT_CONTRACT = Object.freeze({
  stable: [
    'WebSocketServer',
    'createWebSocketServer',
    'WebSocketConnection',
    'FrameReceiver',
    'SocketIOSkin',
    'ExpressSkin',
    'RealtimeIO'
  ],

  advanced: [
    'WebRTCSignalingHub',
    'StunServer',
    'RedisClusterAdapter',
    'RedisPresenceAdapter',
    'RedisRtcDirectoryAdapter',
    'EventProtocol',
    'compression helpers'
  ],

  clients: [
    'RawSocketClient',
    'ClientWsRouter',
    'defineClientWsRoutes',
    'DeterministicRTCClient'
  ],

  deprecatedButPreserved: [
    'direct protocol helper exports below the TODO marker'
  ],

  preferredProtocolImport: 'import { EventProtocol } from "#ws";'
});

const DEFAULT_SERVER_OPTIONS = Object.freeze({
  host: '0.0.0.0',
  port: null,

  path: null,

  autoListen: true,
  createServer: true,

  allowedOrigins: null,
  compress: false,

  maxConnections: 0,
  maxConnectionsPerIp: 0,

  handshakeTimeoutMs: 15_000,

  closeCode: 1001,
  closeReason: 'Server shutting down',
  closeTimeoutMs: 5_000,

  upgradeRateLimit: {
    enabled: false,
    max: 0,
    windowMs: 1_000,
    maxKeys: 50_000
  },

  healthResponse: 'RawNode WebSocket Server Running',

  noDelay: true,
  keepAlive: true,

  logger: null,
  metrics: null,
  events: null,
  hooks: null,

  debug: false
});

const HTTP_STATUS_TEXT = Object.freeze({
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  408: 'Request Timeout',
  413: 'Payload Too Large',
  426: 'Upgrade Required',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable'
});

function now() {
  return Date.now();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPromiseLike(value) {
  return value && typeof value === 'object' && typeof value.then === 'function';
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

function normalizePath(path) {
  if (path === null || path === undefined || path === '' || path === '*') return null;

  let value = String(path).trim();

  if (!value) return null;
  if (!value.startsWith('/')) value = `/${value}`;

  value = value.replace(/\/{2,}/g, '/');

  if (value.length > 1 && value.endsWith('/')) {
    value = value.slice(0, -1);
  }

  return value || null;
}

function parseUrlPath(reqUrl) {
  try {
    return normalizePath(new URL(reqUrl || '/', 'http://localhost').pathname) || '/';
  } catch {
    return '/';
  }
}

function remoteAddress(req, socket, trustProxy = false) {
  if (trustProxy) {
    const forwarded = req?.headers?.['x-forwarded-for'];

    if (forwarded) {
      const first = String(forwarded).split(',')[0]?.trim();
      if (first) return first;
    }
  }

  return socket?.remoteAddress ||
    req?.socket?.remoteAddress ||
    req?.connection?.remoteAddress ||
    'unknown';
}

function sanitizeHeaderValue(value) {
  return String(value ?? '')
    .replace(/[\r\n\0]/g, '')
    .trim();
}

function writeHttpRejection(socket, statusCode, message, extraHeaders = null) {
  const code = Number.isInteger(statusCode) ? statusCode : 400;
  const reason = sanitizeHeaderValue(message || HTTP_STATUS_TEXT[code] || 'Bad Request');

  const lines = [
    `HTTP/1.1 ${code} ${reason}`,
    'Connection: close',
    'Content-Length: 0'
  ];

  if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [name, value] of Object.entries(extraHeaders)) {
      const safeName = String(name || '').replace(/[^A-Za-z0-9_-]/g, '');
      const safeValue = sanitizeHeaderValue(value);

      if (safeName && safeValue) {
        lines.push(`${safeName}: ${safeValue}`);
      }
    }
  }

  lines.push('', '');

  try {
    if (socket && socket.destroyed !== true && socket.writable !== false) {
      socket.write(lines.join('\r\n'));
    }
  } catch {
    // ignore
  }

  try {
    socket?.destroy?.();
  } catch {
    // ignore
  }
}

function createInternalHttpServer(options) {
  const handler = typeof options.requestHandler === 'function'
    ? options.requestHandler
    : (_req, res) => {
        const body = String(options.healthResponse || DEFAULT_SERVER_OPTIONS.healthResponse);

        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': Buffer.byteLength(body)
        });

        res.end(body);
      };

  return createServer(handler);
}

function normalizeRateLimit(value) {
  if (value === false || value === null || value === undefined) {
    return {
      enabled: false,
      max: 0,
      windowMs: 1_000,
      maxKeys: 50_000
    };
  }

  if (value === true) {
    return {
      enabled: true,
      max: 240,
      windowMs: 1_000,
      maxKeys: 50_000
    };
  }

  const raw = isPlainObject(value) ? value : {};

  const max = toNonNegativeInt(raw.max ?? raw.limit ?? raw.maxPerWindow, 0);

  return {
    enabled: raw.enabled !== false && max > 0,
    max,
    windowMs: toPositiveInt(raw.windowMs, 1_000),
    maxKeys: toPositiveInt(raw.maxKeys, 50_000)
  };
}

function normalizeServerOptions(options = {}) {
  const raw = isPlainObject(options) ? options : {};

  return {
    ...DEFAULT_SERVER_OPTIONS,
    ...raw,

    path: normalizePath(raw.path),

    port: raw.port === null || raw.port === undefined
      ? null
      : toPositiveInt(raw.port, null),

    host: raw.host || DEFAULT_SERVER_OPTIONS.host,

    allowedOrigins: raw.allowedOrigins || null,
    compress: raw.compress === true,

    autoListen: raw.autoListen !== false,
    createServer: raw.createServer !== false,

    maxConnections: toNonNegativeInt(raw.maxConnections, DEFAULT_SERVER_OPTIONS.maxConnections),
    maxConnectionsPerIp: toNonNegativeInt(raw.maxConnectionsPerIp, DEFAULT_SERVER_OPTIONS.maxConnectionsPerIp),

    handshakeTimeoutMs: toNonNegativeInt(raw.handshakeTimeoutMs, DEFAULT_SERVER_OPTIONS.handshakeTimeoutMs),
    closeTimeoutMs: toNonNegativeInt(raw.closeTimeoutMs, DEFAULT_SERVER_OPTIONS.closeTimeoutMs),

    closeCode: toPositiveInt(raw.closeCode, DEFAULT_SERVER_OPTIONS.closeCode),
    closeReason: String(raw.closeReason || DEFAULT_SERVER_OPTIONS.closeReason),

    upgradeRateLimit: normalizeRateLimit(raw.upgradeRateLimit ?? raw.rateLimit),

    hooks: isPlainObject(raw.hooks) ? raw.hooks : null,
    debug: raw.debug === true
  };
}

class FixedWindowRateLimiter {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.max = toNonNegativeInt(options.max, 0);
    this.windowMs = toPositiveInt(options.windowMs, 1_000);
    this.maxKeys = toPositiveInt(options.maxKeys, 50_000);
    this.map = new Map();
    this._lastSweep = 0;
  }

  take(key, timestamp = now()) {
    if (!this.enabled || this.max <= 0) return true;

    const id = String(key || 'unknown');

    let record = this.map.get(id);

    if (!record || timestamp >= record.resetAt) {
      record = {
        count: 0,
        resetAt: timestamp + this.windowMs
      };

      this.map.set(id, record);
    }

    record.count++;

    this.sweep(timestamp);

    return record.count <= this.max;
  }

  sweep(timestamp = now()) {
    if (timestamp - this._lastSweep < this.windowMs) return;

    this._lastSweep = timestamp;

    for (const [key, record] of this.map) {
      if (timestamp >= record.resetAt) {
        this.map.delete(key);
      }
    }

    while (this.map.size > this.maxKeys) {
      const first = this.map.keys().next().value;
      this.map.delete(first);
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      max: this.max,
      windowMs: this.windowMs,
      maxKeys: this.maxKeys,
      keys: this.map.size
    };
  }

  clear() {
    this.map.clear();
  }
}

function makeStats() {
  return {
    createdAt: now(),

    attaches: 0,
    detaches: 0,

    listens: 0,
    closes: 0,
    destroys: 0,

    upgrades: 0,
    upgradesAccepted: 0,
    upgradesRejected: 0,
    upgradesIgnored: 0,

    connections: 0,
    disconnections: 0,

    broadcasts: 0,
    broadcastRecipients: 0,
    broadcastSkipped: 0,
    broadcastBackpressure: 0,
    broadcastErrors: 0,

    errors: 0,

    bytesOut: 0,

    lastUpgradeAt: 0,
    lastConnectionAt: 0,
    lastDisconnectAt: 0,
    lastBroadcastAt: 0,
    lastErrorAt: 0
  };
}

function normalizeExcept(value) {
  if (!value) return new Set();

  const input = Array.isArray(value) || value instanceof Set
    ? Array.from(value)
    : [value];

  const out = new Set();

  for (const item of input) {
    if (!item) continue;

    if (typeof item === 'string') {
      out.add(item);
      continue;
    }

    if (item.id) out.add(item.id);
  }

  return out;
}

function clientIsOpen(client) {
  if (!client) return false;
  if (client.isClosed === true) return false;

  const state = client.readyState;

  if (
    state === 'CLOSED' ||
    state === 'CLOSING' ||
    state === 2 ||
    state === 3
  ) {
    return false;
  }

  return true;
}

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value));
}

function waitForServerClose(server) {
  return new Promise((resolve) => {
    if (!server || server.listening !== true) {
      resolve();
      return;
    }

    try {
      server.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

function waitForClientClose(client, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    let timer = null;

    const finish = () => {
      if (done) return;
      done = true;

      if (timer) clearTimeout(timer);

      try {
        client?.removeListener?.('close', finish);
      } catch {
        // ignore
      }

      resolve();
    };

    try {
      client?.once?.('close', finish);
    } catch {
      resolve();
      return;
    }

    if (timeoutMs > 0) {
      timer = setTimeout(finish, timeoutMs);
      timer.unref?.();
    }
  });
}

export class WebSocketServerError extends Error {
  constructor(message, code = 'WEBSOCKET_SERVER_ERROR', details = null) {
    super(message);
    this.name = 'WebSocketServerError';
    this.code = code;
    this.details = details;
  }
}

export class WebSocketServer extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeServerOptions(options);

    this.id = this.options.id || randomUUID();

    this.createdAt = now();
    this.closedAt = 0;

    this.server = null;
    this._ownsServer = false;

    this.clients = new Set();
    this._clients = new Map();
    this._clientMeta = new WeakMap();

    this._servers = new Map();
    this._ipCounts = new Map();
    this._closing = false;
    this._closed = false;

    this._rateLimiter = new FixedWindowRateLimiter(this.options.upgradeRateLimit);

    this.stats = makeStats();

    /**
     * Backward-compatible property:
     *   server.onConnection = (ws, req) => {}
     */
    this.onConnection = typeof this.options.onConnection === 'function'
      ? this.options.onConnection
      : null;

    this.setMaxListeners(
      Number.isFinite(this.options.maxListeners)
        ? this.options.maxListeners
        : 0
    );

    if (this.options.server) {
      this.attach(this.options.server);
    } else if (this.options.createServer) {
      this._createInternalServer();
    }

    if (this.options.port && this.options.autoListen !== false && this._ownsServer) {
      this.listen(this.options.port, this.options.host).catch((error) => {
        this._handleError(error, { phase: 'autoListen' });
      });
    }
  }

  get clientsCount() {
    return this.clients.size;
  }

  get isListening() {
    return !!this.server && this.server.listening === true;
  }

  get isClosing() {
    return this._closing === true;
  }

  get isClosed() {
    return this._closed === true;
  }

  get uptimeMs() {
    return (this.closedAt || now()) - this.createdAt;
  }

  _createInternalServer() {
    if (this.server) return this.server;

    this.server = createInternalHttpServer(this.options);
    this._ownsServer = true;
    this.attach(this.server);

    return this.server;
  }

  attach(server) {
    if (!server || typeof server.on !== 'function') {
      throw new WebSocketServerError(
        'WebSocketServer.attach(server) requires an HTTP server/EventEmitter.',
        'BAD_SERVER'
      );
    }

    if (this._servers.has(server)) {
      return this;
    }

    const onUpgrade = (req, socket, head) => {
      this.handleConnection(req, socket, head);
    };

    const onError = (error) => {
      this._handleError(error, { phase: 'http:error' });
    };

    const onClose = () => {
      this._emitLifecycle('server:close', { at: now() });
    };

    const onListening = () => {
      this._emitLifecycle('listening', {
        address: typeof server.address === 'function' ? server.address() : null,
        at: now()
      });
    };

    server.on('upgrade', onUpgrade);
    server.on('error', onError);
    server.on('close', onClose);
    server.on('listening', onListening);

    this._servers.set(server, {
      onUpgrade,
      onError,
      onClose,
      onListening,
      attachedAt: now()
    });

    this.server = this.server || server;
    this.stats.attaches++;

    this._emitLifecycle('attach', {
      server,
      at: now()
    });

    return this;
  }

  detach(server = null) {
    const targets = server
      ? [server]
      : Array.from(this._servers.keys());

    for (const target of targets) {
      const record = this._servers.get(target);
      if (!record) continue;

      try {
        target.removeListener?.('upgrade', record.onUpgrade);
        target.removeListener?.('error', record.onError);
        target.removeListener?.('close', record.onClose);
        target.removeListener?.('listening', record.onListening);
      } catch {
        // ignore detach failures
      }

      this._servers.delete(target);
      this.stats.detaches++;
    }

    if (server === null || this.server === server) {
      this.server = this._servers.keys().next().value || this.server;
    }

    this._emitLifecycle('detach', {
      server,
      all: server === null,
      at: now()
    });

    return this;
  }

  listen(port = this.options.port, host = this.options.host) {
    if (!this.server) {
      this._createInternalServer();
    }

    if (!port && port !== 0) {
      return Promise.reject(new WebSocketServerError(
        'WebSocketServer.listen(port) requires a port.',
        'BAD_PORT'
      ));
    }

    if (this.server.listening) {
      return Promise.resolve(this);
    }

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        try {
          this.server.removeListener('error', onError);
          this.server.removeListener('listening', onListening);
        } catch {
          // ignore
        }
      };

      const onError = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };

      const onListening = () => {
        if (settled) return;
        settled = true;
        cleanup();

        this.stats.listens++;

        this._emitLifecycle('listening', {
          address: typeof this.server.address === 'function' ? this.server.address() : null,
          at: now()
        });

        resolve(this);
      };

      this.server.once('error', onError);
      this.server.once('listening', onListening);

      try {
        if (host) this.server.listen(port, host);
        else this.server.listen(port);
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }

  handleConnection(req, socket, head) {
    this.stats.upgrades++;
    this.stats.lastUpgradeAt = now();

    if (this._closing || this._closed) {
      this.stats.upgradesRejected++;
      writeHttpRejection(socket, 503, 'Server shutting down');
      return;
    }

    const path = parseUrlPath(req?.url || '/');

    if (!this._pathAllowed(path)) {
      this.stats.upgradesIgnored++;
      writeHttpRejection(socket, 404, 'Not Found');
      return;
    }

    const ip = remoteAddress(req, socket, this.options.trustProxy === true);

    if (!this._rateLimiter.take(ip)) {
      this.stats.upgradesRejected++;
      writeHttpRejection(socket, 429, 'Too Many Requests');
      return;
    }

    if (!this._capacityAllows(ip)) {
      this.stats.upgradesRejected++;
      writeHttpRejection(socket, 503, 'Connection capacity reached');
      return;
    }

    let timer = null;
    let timedOut = false;

    if (this.options.handshakeTimeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        this.stats.upgradesRejected++;

        this._emitLifecycle('upgrade:timeout', {
          ip,
          path,
          at: now()
        });

        try {
          writeHttpRejection(socket, 408, 'Request Timeout');
        } catch {
          // ignore
        }
      }, this.options.handshakeTimeoutMs);

      timer.unref?.();
    }

    let extensions = null;

    try {
      extensions = handleUpgrade(req, socket, head, this.options);
    } catch (error) {
      if (timer) clearTimeout(timer);

      this.stats.upgradesRejected++;
      this._handleError(error, {
        phase: 'handleUpgrade',
        ip,
        path
      });

      if (!socket.destroyed) {
        writeHttpRejection(socket, 500, 'Internal Server Error');
      }

      return;
    }

    if (timer) clearTimeout(timer);

    if (timedOut) {
      return;
    }

    if (extensions === null) {
      this.stats.upgradesRejected++;
      return;
    }

    let ws;

    try {
      ws = new WebSocketConnection(socket, head, extensions, this._connectionOptions());
    } catch (error) {
      this.stats.upgradesRejected++;

      this._handleError(error, {
        phase: 'connection:create',
        ip,
        path
      });

      try {
        socket.destroy();
      } catch {
        // ignore
      }

      return;
    }

    this._registerClient(ws, req, {
      ip,
      path,
      extensions,
      connectedAt: now()
    });

    this.stats.upgradesAccepted++;
  }

  broadcast(data, options = {}) {
    const except = normalizeExcept(options.except);
    const filter = typeof options.filter === 'function' ? options.filter : null;

    const sendOptions = {
      ...(isPlainObject(options.sendOptions) ? options.sendOptions : {}),
      compress: options.compress === undefined ? false : options.compress
    };

    let sent = 0;
    let skipped = 0;
    let backpressure = 0;
    let errors = 0;
    let bytes = 0;

    for (const client of this.clients) {
      const id = client.id || null;

      if (except.has(id) || !clientIsOpen(client)) {
        skipped++;
        continue;
      }

      if (filter && filter(client, this._clientMeta.get(client) || null) === false) {
        skipped++;
        continue;
      }

      try {
        const ok = client.send(data, sendOptions);
        bytes += byteLength(data);

        if (ok === false) backpressure++;
        sent++;
      } catch (error) {
        errors++;

        this._handleError(error, {
          phase: 'broadcast',
          clientId: id
        });
      }
    }

    this.stats.broadcasts++;
    this.stats.broadcastRecipients += sent;
    this.stats.broadcastSkipped += skipped;
    this.stats.broadcastBackpressure += backpressure;
    this.stats.broadcastErrors += errors;
    this.stats.bytesOut += bytes;
    this.stats.lastBroadcastAt = now();

    const result = {
      ok: errors === 0,
      sent,
      skipped,
      backpressure,
      errors,
      bytes
    };

    this._emitLifecycle('broadcast', result);

    return result;
  }

  send(data, options = {}) {
    return this.broadcast(data, options);
  }

  getClient(id) {
    return this._clients.get(String(id)) || null;
  }

  connectionIds() {
    return Array.from(this._clients.keys());
  }

  forEachClient(fn) {
    if (typeof fn !== 'function') return this;

    for (const client of this.clients) {
      fn(client, this._clientMeta.get(client) || null);
    }

    return this;
  }

  snapshot(options = {}) {
    const includeClients = options.includeClients === true;

    const base = {
      type: 'WebSocketServer',
      version: RAWNODE_WEBSOCKET_VERSION,
      id: this.id,

      createdAt: this.createdAt,
      closedAt: this.closedAt || null,
      uptimeMs: this.uptimeMs,

      listening: this.isListening,
      closing: this.isClosing,
      closed: this.isClosed,

      ownedServer: this._ownsServer,
      attachedServers: this._servers.size,

      clients: this.clients.size,
      clientIds: this.connectionIds(),

      options: {
        path: this.options.path,
        compress: this.options.compress,
        maxConnections: this.options.maxConnections,
        maxConnectionsPerIp: this.options.maxConnectionsPerIp,
        handshakeTimeoutMs: this.options.handshakeTimeoutMs,
        closeTimeoutMs: this.options.closeTimeoutMs
      },

      rateLimit: this._rateLimiter.snapshot(),

      stats: { ...this.stats }
    };

    if (includeClients) {
      base.clientDetails = this.connectionIds().map((id) => {
        const client = this._clients.get(id);
        const meta = this._clientMeta.get(client) || null;

        return {
          id,
          open: clientIsOpen(client),
          meta,
          snapshot: typeof client?.snapshot === 'function'
            ? client.snapshot()
            : null
        };
      });
    }

    return base;
  }

  metrics() {
    return {
      version: RAWNODE_WEBSOCKET_VERSION,

      clients: this.clients.size,
      listening: this.isListening ? 1 : 0,
      closing: this.isClosing ? 1 : 0,
      closed: this.isClosed ? 1 : 0,

      ...this.stats
    };
  }

  prometheus(prefix = 'rawnode_ws_server') {
    const m = this.metrics();

    return [
      `# TYPE ${prefix}_clients gauge`,
      `${prefix}_clients ${m.clients}`,

      `# TYPE ${prefix}_listening gauge`,
      `${prefix}_listening ${m.listening}`,

      `# TYPE ${prefix}_upgrades_total counter`,
      `${prefix}_upgrades_total ${m.upgrades}`,

      `# TYPE ${prefix}_upgrades_accepted_total counter`,
      `${prefix}_upgrades_accepted_total ${m.upgradesAccepted}`,

      `# TYPE ${prefix}_upgrades_rejected_total counter`,
      `${prefix}_upgrades_rejected_total ${m.upgradesRejected}`,

      `# TYPE ${prefix}_connections_total counter`,
      `${prefix}_connections_total ${m.connections}`,

      `# TYPE ${prefix}_disconnections_total counter`,
      `${prefix}_disconnections_total ${m.disconnections}`,

      `# TYPE ${prefix}_broadcasts_total counter`,
      `${prefix}_broadcasts_total ${m.broadcasts}`,

      `# TYPE ${prefix}_broadcast_recipients_total counter`,
      `${prefix}_broadcast_recipients_total ${m.broadcastRecipients}`,

      `# TYPE ${prefix}_broadcast_errors_total counter`,
      `${prefix}_broadcast_errors_total ${m.broadcastErrors}`,

      `# TYPE ${prefix}_errors_total counter`,
      `${prefix}_errors_total ${m.errors}`
    ].join('\n') + '\n';
  }

  health() {
    const clientsOk =
      this.options.maxConnections === 0 ||
      this.clients.size < this.options.maxConnections;

    const ok = !this._closed && !this._closing && clientsOk;

    return {
      ok,
      listening: this.isListening,
      closing: this.isClosing,
      closed: this.isClosed,
      clients: this.clients.size,
      maxConnections: this.options.maxConnections,
      attachedServers: this._servers.size,
      rateLimit: this._rateLimiter.snapshot(),
      at: now()
    };
  }

  async close(code = this.options.closeCode, reason = this.options.closeReason, options = {}) {
    if (isPlainObject(code)) {
      options = code;
      code = options.code || this.options.closeCode;
      reason = options.reason || this.options.closeReason;
    }

    if (this._closed) return this;

    this._closing = true;
    this.stats.closes++;

    const closeTimeoutMs = toNonNegativeInt(
      options.timeoutMs ?? options.closeTimeoutMs,
      this.options.closeTimeoutMs
    );

    this._emitLifecycle('closing', {
      code,
      reason,
      clients: this.clients.size,
      at: now()
    });

    const waits = [];

    for (const client of Array.from(this.clients)) {
      waits.push(waitForClientClose(client, closeTimeoutMs));

      try {
        client.close?.(code, reason);
      } catch (error) {
        this._handleError(error, {
          phase: 'client:close',
          clientId: client?.id || null
        });
      }
    }

    if (waits.length) {
      await Promise.all(waits);
    }

    for (const client of Array.from(this.clients)) {
      try {
        client.terminate?.('Server shutdown');
      } catch {
        // ignore
      }
    }

    this.clients.clear();
    this._clients.clear();
    this._ipCounts.clear();
    this._rateLimiter.clear();

    if (options.detach !== false) {
      this.detach();
    }

    if ((this._ownsServer || options.closeServer === true) && this.server) {
      await waitForServerClose(this.server);
    }

    this._closing = false;
    this._closed = true;
    this.closedAt = now();

    this._emitLifecycle('close', {
      code,
      reason,
      at: this.closedAt
    });

    return this;
  }

  destroy(reason = 'Server destroyed') {
    if (this._closed) return this;

    this.stats.destroys++;
    this._closing = true;

    for (const client of Array.from(this.clients)) {
      try {
        client.terminate?.(reason);
      } catch {
        // ignore
      }
    }

    this.clients.clear();
    this._clients.clear();
    this._ipCounts.clear();
    this._rateLimiter.clear();

    this.detach();

    if (this._ownsServer && this.server) {
      try {
        this.server.close?.();
      } catch {
        // ignore
      }
    }

    this._closing = false;
    this._closed = true;
    this.closedAt = now();

    this._emitLifecycle('destroy', {
      reason,
      at: this.closedAt
    });

    return this;
  }

  _registerClient(ws, req, meta) {
    let id = ws.id || null;

    if (!id) {
      id = randomUUID();

      try {
        Object.defineProperty(ws, 'id', {
          value: id,
          configurable: true
        });
      } catch {
        ws.id = id;
      }
    }

    const clientMeta = {
      id,
      request: req,
      ip: meta.ip,
      path: meta.path,
      extensions: meta.extensions || '',
      connectedAt: meta.connectedAt || now(),
      handshake: req?.rawnodeWebSocket || req?.rawnodeWsHandshake || null
    };

    this.clients.add(ws);
    this._clients.set(id, ws);
    this._clientMeta.set(ws, clientMeta);

    this._ipCounts.set(meta.ip, (this._ipCounts.get(meta.ip) || 0) + 1);

    this.stats.connections++;
    this.stats.lastConnectionAt = now();

    const cleanup = (code = 1006, reason = 'Disconnected') => {
      this._unregisterClient(ws, code, reason);
    };

    try {
      ws.once?.('close', cleanup);
      ws.on?.('error', (error) => {
        this._handleError(error, {
          phase: 'client:error',
          clientId: id
        });
      });
    } catch {
      // ignore
    }

    this._emitLifecycle('connection', ws, req);

    if (typeof this.onConnection === 'function') {
      try {
        this.onConnection(ws, req);
      } catch (error) {
        this._handleError(error, {
          phase: 'onConnection',
          clientId: id
        });
      }
    }

    return ws;
  }

  _unregisterClient(ws, code = 1006, reason = 'Disconnected') {
    if (!ws) return;

    const meta = this._clientMeta.get(ws) || null;
    const id = ws.id || meta?.id || null;

    if (id) this._clients.delete(String(id));

    this.clients.delete(ws);

    if (meta?.ip) {
      const next = (this._ipCounts.get(meta.ip) || 1) - 1;
      if (next <= 0) this._ipCounts.delete(meta.ip);
      else this._ipCounts.set(meta.ip, next);
    }

    this.stats.disconnections++;
    this.stats.lastDisconnectAt = now();

    this._emitLifecycle('disconnect', {
      client: ws,
      id,
      code,
      reason,
      meta,
      at: this.stats.lastDisconnectAt
    });
  }

  _pathAllowed(path) {
    const configured = this.options.path;

    if (!configured) return true;

    const paths = Array.isArray(configured)
      ? configured.map(normalizePath)
      : [normalizePath(configured)];

    return paths.some((candidate) => candidate === path);
  }

  _capacityAllows(ip) {
    if (this.options.maxConnections > 0 && this.clients.size >= this.options.maxConnections) {
      return false;
    }

    if (this.options.maxConnectionsPerIp > 0) {
      const count = this._ipCounts.get(ip) || 0;
      if (count >= this.options.maxConnectionsPerIp) return false;
    }

    return true;
  }

  _connectionOptions() {
    const {
      server,
      port,
      host,
      autoListen,
      createServer: createServerOption,
      requestHandler,
      onConnection,
      ...rest
    } = this.options;

    return {
      ...rest,
      metrics: this.options.metrics,
      logger: this.options.logger,
      debug: this.options.debug
    };
  }

  _emitLifecycle(event, ...args) {
    try {
      super.emit(event, ...args);
    } catch (error) {
      this._handleError(error, {
        phase: `emit:${event}`
      });
    }

    try {
      const external = this.options.events;

      if (external && typeof external.emit === 'function') {
        external.emit(`ws:server:${event}`, ...args);
      }
    } catch {
      // ignore external event bridge failures
    }

    try {
      const hook = this.options.hooks?.[event] || this.options[`on${event}`];

      if (typeof hook === 'function') {
        hook(...args, this);
      }
    } catch (error) {
      this._handleError(error, {
        phase: `hook:${event}`
      });
    }

    this._metric(`ws.server.${event}`, 1);
  }

  _metric(name, value = 1, tags = {}) {
    const metrics = this.options.metrics;

    if (!metrics) return;

    try {
      if (typeof metrics === 'function') {
        metrics(name, value, tags);
        return;
      }

      if (typeof metrics.increment === 'function') {
        metrics.increment(name, value, tags);
        return;
      }

      if (typeof metrics.observe === 'function') {
        metrics.observe(name, value, tags);
      }
    } catch {
      // metrics must never affect realtime behavior
    }
  }

  _handleError(error, meta = null) {
    this.stats.errors++;
    this.stats.lastErrorAt = now();

    try {
      if (this.options.debug && this.options.logger) {
        this.options.logger.error?.('[RawNode WebSocketServer]', error, meta);
      }
    } catch {
      // ignore logger failures
    }

    this._metric('ws.server.error', 1, {
      phase: String(meta?.phase || 'unknown'),
      code: String(error?.code || 'ERROR')
    });

    if (super.listenerCount('error') > 0) {
      try {
        super.emit('error', error, meta);
      } catch {
        // ignore error-listener failures
      }
    }

    try {
      const hook = this.options.hooks?.error || this.options.onError;
      if (typeof hook === 'function') hook(error, meta, this);
    } catch {
      // ignore hook failures
    }
  }
}

// -----------------------------------------------------------------------------
// Stable public exports
// -----------------------------------------------------------------------------

export { SocketIOSkin } from './skins/events/index.js';
export { ExpressSkin } from './skins/router/index.js';

export { WebSocketConnection } from './core/connection.js';
export { FrameReceiver } from './core/receiver.js';

export {
  CompressionError,
  PerMessageDeflate,
  compressMessage,
  decompressMessage,
  createPerMessageDeflate,
  negotiatePerMessageDeflate,
  normalizeCompressionOptions,
  compressionLimiterSnapshot
} from './core/compressor.js';

export * as WebSocketConstants from './core/constants.js';
export * as WebSocketCompression from './core/compressor.js';

// -----------------------------------------------------------------------------
// Advanced public exports
// -----------------------------------------------------------------------------

export { RealtimeIO } from './engine/RealtimeIO.js';

export {
  WebRTCSignalingHub,
  RTC_EVENTS,
  RTC_LEGACY_EVENTS,
  RTC_TOPOLOGIES
} from './signaling/webrtc.js';

export { StunServer } from './ice/stun.js';

export { RedisClusterAdapter } from './skins/events/redis-adapter.js';
export { RedisPresenceAdapter } from './presence/redis-presence.js';
export { RedisRtcDirectoryAdapter } from './signaling/redis-rtc-directory.js';

// -----------------------------------------------------------------------------
// Optional client helpers
// -----------------------------------------------------------------------------

export {
  RawSocketClient,
  RAW_SOCKET_CLIENT_VERSION,
  RAW_SOCKET_STATE,
  io as createRawSocketClient,
  connect as connectRawSocketClient,
} from './client/RawSocketClient.js';
export { DeterministicRTCClient } from './client/DeterministicRTCClient.js';
export * from './client/routing/index.js';

// -----------------------------------------------------------------------------
// Deprecated-but-preserved protocol exports
// -----------------------------------------------------------------------------
//
// TODO: remove the following direct protocol exports in a future major release.
//
// Preferred:
//   import { EventProtocol } from '#ws';
//   EventProtocol.pack(...)
//
// Preserved for compatibility:
//   import { pack, decode, ACK_EVENT } from '#ws';
//
// Do not remove abruptly. Keep these until the next major-version migration.

export {
  EVENT_PROTOCOL_VERSION,
  ACK_EVENT,
  WIRE_FORMAT,
  PACKET_KIND,
  PROTOCOL_ERROR,
  PROTOCOL_CLOSE_CODE,
  DEFAULT_PROTOCOL_LIMITS,
  DEFAULT_PROTOCOL_OPTIONS,
  ProtocolError,
  isValidAckId,
  pack,
  tryPack,
  packAck,
  tryPackAck,
  unpack,
  unpacked,
  decode,
  decodeStrict,
  ackOk,
  ackError,
  isProtocolPacket,
  isAckPacket,
  assertEventName,
  assertAckId,
  packetSummary,
  packClusterBroadcast,
  tryPackClusterBroadcast,
  unpackClusterBroadcast,
  createEventProtocol
} from './skins/events/protocol.js';

export {
  DEFAULT_PROTOCOL_OPTIONS as EVENT_PROTOCOL_DEFAULTS,
  ProtocolError as EventProtocolError,
  assertAckId as assertProtocolAckId,
  createEventProtocol as createProtocol
} from './skins/events/protocol.js';

export * as EventProtocol from './skins/events/protocol.js';

// -----------------------------------------------------------------------------
// Public factories
// -----------------------------------------------------------------------------

export function createWebSocketServer(options = {}) {
  return new WebSocketServer(options);
}

export function createSocketIOServer(httpServer = null, options = {}) {
  return new SocketIOSkin(httpServer, options);
}

export function createExpressWebSocketRouter(httpServer = null, options = {}) {
  return new ExpressSkin(httpServer, options);
}

export function createRealtimeIO(options = {}) {
  return new RealtimeIO(options);
}

export function createWebRTCSignalingHub(options = {}) {
  return new WebRTCSignalingHub(options);
}

export function createStunServer(options = {}) {
  return new StunServer(options);
}

export function createWebSocketConnection(socket, head, extensions = '', options = {}) {
  return new WebSocketConnection(socket, head, extensions, options);
}

export function rawnodeWebSocketContract() {
  return {
    version: RAWNODE_WEBSOCKET_VERSION,
    exports: WEBSOCKET_EXPORT_CONTRACT,
    preferredProtocolImport: WEBSOCKET_EXPORT_CONTRACT.preferredProtocolImport,
    server: {
      className: 'WebSocketServer',
      lowLevel: true,
      distinctFrom: [
        'SocketIOSkin',
        'ExpressSkin',
        'RealtimeIO'
      ]
    }
  };
}

export default WebSocketServer;
