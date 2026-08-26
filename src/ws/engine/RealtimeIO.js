'use strict';

// src/ws/engine/RealtimeIO.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

import { handleUpgrade } from '../core/handshake.js';
import { WebSocketConnection } from '../core/connection.js';
import { RoomManager } from '../skins/events/room-manager.js';
import { EventSocket } from '../skins/events/socket.js';
import { pack } from '../skins/events/protocol.js';

const DEFAULT_MIDDLEWARE_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_CONNECTIONS = 0; // 0 = unlimited
const DEFAULT_MAX_NAMESPACES = 0;  // 0 = unlimited
const DEFAULT_UPGRADE_RATE_WINDOW_MS = 1_000;
const DEFAULT_UPGRADE_RATE_LIMIT = 0; // 0 = disabled

const INTERNAL_EVENTS = new Set([
  'connection',
  'disconnect',
  'error',
  'close',
  'namespace',
  'upgrade',
  'upgrade:rejected',
  'middleware:error',
  'plugin:error',
  '*'
]);

/*
 * These errors represent deliberate namespace-admission decisions rather than
 * internal WebSocket runtime failures.
 */
const NAMESPACE_ADMISSION_ERROR_CODES =
  new Set([
    'NAMESPACE_DENIED',
    'NAMESPACE_NOT_ALLOWED',
    'UNKNOWN_NAMESPACE',
  ]);

function isNamespaceAdmissionError(
  error,
) {
  return NAMESPACE_ADMISSION_ERROR_CODES.has(
    String(
      error?.code ||
      '',
    ),
  );
}

function now() {
  return Date.now();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value ?? ''));
}

function normalizeNamespace(name) {
  if (!name) return '/';

  let n = String(name).trim();

  if (!n) return '/';
  if (!n.startsWith('/')) n = '/' + n;
  if (n.length > 1 && n.endsWith('/')) n = n.slice(0, -1);

  // normalize accidental doubles but keep root
  n = n.replace(/\/{2,}/g, '/');

  return n || '/';
}

function normalizePath(path) {
  let p = String(path || '/').trim();

  if (!p) return '/';
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);

  p = p.replace(/\/{2,}/g, '/');

  return p || '/';
}

function safeParseUrl(reqUrl) {
  try {
    const u = new URL(reqUrl || '/', 'http://localhost');
    const query = Object.create(null);

    for (const [k, v] of u.searchParams.entries()) {
      query[k] = v;
    }

    return {
      pathname: u.pathname || '/',
      query,
      search: u.search || ''
    };
  } catch (_) {
    return {
      pathname: '/',
      query: Object.create(null),
      search: ''
    };
  }
}

function socketAddress(req) {
  return (
    req?.socket?.remoteAddress ||
    req?.connection?.remoteAddress ||
    req?.headers?.['x-forwarded-for']?.split(',')?.[0]?.trim() ||
    null
  );
}

function header(req, name) {
  const key = String(name || '').toLowerCase();
  return req?.headers?.[key] ?? null;
}

function isAllowedByList(value, list) {
  if (!list) return true;

  const arr = Array.isArray(list) ? list : [list];
  if (!arr.length) return true;

  for (const item of arr) {
    if (item == null) continue;

    if (item instanceof RegExp && item.test(value)) return true;
    if (typeof item === 'function') {
      try {
        if (item(value) === true) return true;
      } catch (_) {}
      continue;
    }

    if (String(item) === value) return true;
  }

  return false;
}

function isDeniedByList(value, list) {
  if (!list) return false;

  const arr = Array.isArray(list) ? list : [list];

  for (const item of arr) {
    if (item == null) continue;

    if (item instanceof RegExp && item.test(value)) return true;
    if (typeof item === 'function') {
      try {
        if (item(value) === true) return true;
      } catch (_) {}
      continue;
    }

    if (String(item) === value) return true;
  }

  return false;
}

function createUpgradeRateLimiter(options = {}) {
  const limit = toNonNegativeInt(options.limit ?? options.max ?? DEFAULT_UPGRADE_RATE_LIMIT, DEFAULT_UPGRADE_RATE_LIMIT);
  const windowMs = toPositiveInt(options.windowMs ?? DEFAULT_UPGRADE_RATE_WINDOW_MS, DEFAULT_UPGRADE_RATE_WINDOW_MS);

  if (!limit) {
    return {
      hit() {
        return true;
      },
      snapshot() {
        return { enabled: false, limit: 0, windowMs, keys: 0 };
      },
      clear() {}
    };
  }

  const buckets = new Map();

  return {
    hit(key) {
      const k = key || 'unknown';
      const ts = now();
      let rec = buckets.get(k);

      if (!rec || ts - rec.startedAt >= windowMs) {
        rec = { startedAt: ts, count: 0 };
        buckets.set(k, rec);
      }

      rec.count++;

      return rec.count <= limit;
    },

    snapshot() {
      return {
        enabled: true,
        limit,
        windowMs,
        keys: buckets.size
      };
    },

    clear() {
      buckets.clear();
    }
  };
}

function makeStats() {
  const ts = now();

  return {
    createdAt: ts,
    startedAt: ts,

    upgrades: 0,
    upgradeRejected: 0,
    upgradeAccepted: 0,

    socketsCreated: 0,
    connections: 0,
    disconnects: 0,
    activeConnections: 0,
    maxConcurrentConnections: 0,

    namespacesCreated: 0,
    namespacesDeleted: 0,

    broadcasts: 0,
    roomBroadcasts: 0,
    broadcastRecipients: 0,
    broadcastSkipped: 0,
    broadcastErrors: 0,
    broadcastBytes: 0,

    middlewareRuns: 0,
    middlewareErrors: 0,
    middlewareTimeouts: 0,

    pluginErrors: 0,
    reservedEvents: 0,
    unhandledReservedEvents: 0,

    errors: 0,
    closes: 0
  };
}

function makeNamespaceStats() {
  return {
    createdAt: now(),
    connections: 0,
    disconnects: 0,
    broadcasts: 0,
    roomBroadcasts: 0,
    broadcastRecipients: 0,
    broadcastSkipped: 0,
    broadcastErrors: 0,
    broadcastBytes: 0
  };
}

function createError(code, message, extra = null) {
  const err = new Error(message);
  err.name = 'RealtimeIOError';
  err.code = code;

  if (extra && typeof extra === 'object') {
    Object.assign(err, extra);
  }

  return err;
}

function withTimeout(promise, ms, onTimeout) {
  if (!ms || ms <= 0) return promise;

  let timer = null;

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try {
        if (typeof onTimeout === 'function') onTimeout();
      } catch (_) {}

      reject(createError('MIDDLEWARE_TIMEOUT', `Realtime middleware exceeded ${ms}ms.`));
    }, ms);

    timer.unref?.();
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Namespace facade:
 * - .on('connection') subscribes to namespace connection lifecycle.
 * - .emit(event, data) broadcasts an app event to all sockets in this namespace.
 */
class Namespace {
  constructor(io, name) {
    this.io = io;
    this.name = normalizeNamespace(name);

    const roomOptions = isPlainObject(io.options.roomManager)
      ? io.options.roomManager
      : {};

    this.rooms = new RoomManager({
      namespace: this.name,
      observable: io.options.observable !== false,
      ...roomOptions
    });

    this.sockets = new Map(); // socket.id -> EventSocket

    this._emitter = new EventEmitter();
    this._middleware = [];
    this._closed = false;

    this.stats = makeNamespaceStats();

    this._protocolOptions = {
      ...(io.options.protocolOptions || {}),
      allowReservedEvents: true,
      reservedEvents: [
        ...Array.from(io._reservedInbound || []),
        ...Array.from(io._reservedOutbound || [])
      ]
    };

    this._emitter.setMaxListeners(
      Number.isFinite(io.options.maxListeners)
        ? io.options.maxListeners
        : 0
    );

    if (typeof this.rooms.onAny === 'function') {
      this.rooms.onAny((event, payload) => {
        this.io._emitInternal('room:event', {
          namespace: this.name,
          event,
          payload,
          at: now()
        });
      });
    }
  }

  get size() {
    return this.sockets.size;
  }

  use(fn) {
    if (typeof fn === 'function') {
      this._middleware.push(fn);
    }

    return this;
  }

  on(event, fn) {
    this._emitter.on(event, fn);
    return this;
  }

  once(event, fn) {
    this._emitter.once(event, fn);
    return this;
  }

  off(event, fn) {
    this._emitter.off(event, fn);
    return this;
  }

  onAny(fn) {
    if (typeof fn !== 'function') return () => {};
    this._emitter.on('*', fn);
    return () => this._emitter.off('*', fn);
  }

  /**
   * Broadcast to every socket in this namespace.
   *
   * @param {string} event
   * @param {any} data
   * @param {{allowReserved?: boolean, protocolOptions?: object}} [options]
   */
  emit(event, data, options = {}) {
    this.io._assertCanEmit(event, options);

    const msg = this._pack(event, data, null, options);
    const bytes = byteLength(msg);

    let sent = 0;
    let skipped = 0;
    let errors = 0;

    for (const socket of this.sockets.values()) {
      try {
        socket.rawSend(msg);
        sent++;
      } catch (error) {
        errors++;
        this.io._handleError(error, {
          namespace: this.name,
          event,
          socketId: socket?.id || null,
          phase: 'namespace:broadcast'
        });
      }
    }

    this.stats.broadcasts++;
    this.stats.broadcastRecipients += sent;
    this.stats.broadcastSkipped += skipped;
    this.stats.broadcastErrors += errors;
    this.stats.broadcastBytes += bytes;

    this.io.stats.broadcasts++;
    this.io.stats.broadcastRecipients += sent;
    this.io.stats.broadcastSkipped += skipped;
    this.io.stats.broadcastErrors += errors;
    this.io.stats.broadcastBytes += bytes;

    this.io._emitInternal('broadcast', {
      namespace: this.name,
      event,
      bytes,
      sent,
      skipped,
      errors,
      at: now()
    });

    return {
      ok: errors === 0,
      namespace: this.name,
      event,
      sent,
      skipped,
      errors,
      bytes
    };
  }

  to(room) {
    const nsp = this;

    return {
      emit(event, data, options = {}) {
        nsp.io._assertCanEmit(event, options);

        const msg = nsp._pack(event, data, null, options);
        const bytes = byteLength(msg);

        let result = null;

        try {
          result = nsp.rooms.broadcast(room, msg, null);
        } catch (error) {
          nsp.stats.broadcastErrors++;
          nsp.io.stats.broadcastErrors++;

          nsp.io._handleError(error, {
            namespace: nsp.name,
            room,
            event,
            phase: 'room:broadcast'
          });

          return {
            ok: false,
            namespace: nsp.name,
            room,
            event,
            sent: 0,
            skipped: 0,
            errors: 1,
            bytes
          };
        }

        const sent = Number(result?.sent ?? result?.recipients ?? 0);
        const skipped = Number(result?.skipped ?? 0);
        const errors = Number(result?.errors ?? 0);

        nsp.stats.roomBroadcasts++;
        nsp.stats.broadcastRecipients += sent;
        nsp.stats.broadcastSkipped += skipped;
        nsp.stats.broadcastErrors += errors;
        nsp.stats.broadcastBytes += bytes;

        nsp.io.stats.roomBroadcasts++;
        nsp.io.stats.broadcastRecipients += sent;
        nsp.io.stats.broadcastSkipped += skipped;
        nsp.io.stats.broadcastErrors += errors;
        nsp.io.stats.broadcastBytes += bytes;

        nsp.io._emitInternal('room:broadcast', {
          namespace: nsp.name,
          room,
          event,
          bytes,
          sent,
          skipped,
          errors,
          result: result || null,
          at: now()
        });

        return result || {
          ok: true,
          namespace: nsp.name,
          room,
          event,
          sent,
          skipped,
          errors,
          bytes
        };
      }
    };
  }

  except(socketOrSockets) {
    const excluded = new Set(
      Array.isArray(socketOrSockets) || socketOrSockets instanceof Set
        ? Array.from(socketOrSockets)
        : [socketOrSockets]
    );

    const nsp = this;

    return {
      emit(event, data, options = {}) {
        nsp.io._assertCanEmit(event, options);

        const msg = nsp._pack(event, data, null, options);
        const bytes = byteLength(msg);

        let sent = 0;
        let skipped = 0;
        let errors = 0;

        for (const socket of nsp.sockets.values()) {
          if (excluded.has(socket) || excluded.has(socket?.id)) {
            skipped++;
            continue;
          }

          try {
            socket.rawSend(msg);
            sent++;
          } catch (error) {
            errors++;
            nsp.io._handleError(error, {
              namespace: nsp.name,
              event,
              socketId: socket?.id || null,
              phase: 'namespace:except:broadcast'
            });
          }
        }

        nsp.stats.broadcasts++;
        nsp.stats.broadcastRecipients += sent;
        nsp.stats.broadcastSkipped += skipped;
        nsp.stats.broadcastErrors += errors;
        nsp.stats.broadcastBytes += bytes;

        nsp.io.stats.broadcasts++;
        nsp.io.stats.broadcastRecipients += sent;
        nsp.io.stats.broadcastSkipped += skipped;
        nsp.io.stats.broadcastErrors += errors;
        nsp.io.stats.broadcastBytes += bytes;

        return {
          ok: errors === 0,
          namespace: nsp.name,
          event,
          sent,
          skipped,
          errors,
          bytes
        };
      }
    };
  }

  has(socketId) {
    return this.sockets.has(socketId);
  }

  get(socketId) {
    return this.sockets.get(socketId) || null;
  }

  members() {
    return Array.from(this.sockets.values());
  }

  snapshot() {
    const roomSnapshot =
      typeof this.rooms.snapshot === 'function'
        ? this.rooms.snapshot()
        : {
            rooms: typeof this.rooms.allRooms === 'function' ? this.rooms.allRooms() : [],
            stats: this.rooms.stats ? { ...this.rooms.stats } : null
          };

    return {
      name: this.name,
      closed: this._closed,
      sockets: this.sockets.size,
      middleware: this._middleware.length,
      stats: { ...this.stats },
      rooms: roomSnapshot
    };
  }

  close(code = 1001, reason = 'Namespace closing') {
    if (this._closed) return this;

    this._closed = true;

    for (const socket of this.sockets.values()) {
      try {
        socket.disconnect?.(code, reason);
      } catch (_) {
        try {
          socket.conn?.close?.(code, reason);
        } catch (_) {}
      }
    }

    this.sockets.clear();

    try {
      this.rooms.clear?.();
    } catch (_) {}

    this._emitter.removeAllListeners();

    return this;
  }

  _pack(event, data, ackId = null, options = {}) {
    const protocolOptions = {
      ...this._protocolOptions,
      ...(options.protocolOptions || {})
    };

    return pack(event, data, ackId, protocolOptions);
  }

  _emitConnection(socket) {
    this._safeEmit('connection', socket);
  }

  _emitDisconnect(socket, code, reason) {
    this._safeEmit('disconnect', socket, code, reason);
  }

  _safeEmit(event, ...args) {
    try {
      this._emitter.emit(event, ...args);
      this._emitter.emit('*', event, ...args);
    } catch (error) {
      this.io._handleError(error, {
        namespace: this.name,
        event,
        phase: 'namespace:emit'
      });
    }
  }
}

export class RealtimeIO {
  constructor(options = {}) {
    this.options = {
      // HTTP upgrade filtering
      path: options.path || options.basePath || '/',
      dynamicNamespaces: options.dynamicNamespaces !== false,
      allowNamespaceFromPath: options.allowNamespaceFromPath !== false,
      namespaceQueryKey: options.namespaceQueryKey || 'nsp',

      // Namespace policy
      allowedNamespaces: options.allowedNamespaces || null,
      deniedNamespaces: options.deniedNamespaces || null,
      maxNamespaces: toNonNegativeInt(options.maxNamespaces, DEFAULT_MAX_NAMESPACES),

      // Capacity policy
      maxConnections: toNonNegativeInt(options.maxConnections, DEFAULT_MAX_CONNECTIONS),

      // Middleware policy
      middlewareTimeoutMs: toNonNegativeInt(options.middlewareTimeoutMs, DEFAULT_MIDDLEWARE_TIMEOUT_MS),

      // HTTP handshake / core connection pass-through
      allowedOrigins: options.allowedOrigins || null,
      compress: options.compress || false,

      // Shared protocol options passed into EventSocket and Namespace broadcast.
      protocolOptions: isPlainObject(options.protocolOptions) ? options.protocolOptions : {},

      // EventSocket / RoomManager pass-through
      eventSocket: isPlainObject(options.eventSocket) ? options.eventSocket : null,
      socket: isPlainObject(options.socket) ? options.socket : null,
      roomManager: isPlainObject(options.roomManager) ? options.roomManager : null,

      // Observability
      observable: options.observable !== false,
      hooks: isPlainObject(options.hooks) ? options.hooks : null,
      maxListeners: Number.isFinite(options.maxListeners) ? options.maxListeners : 0,

      // Upgrade rate limiting
      upgradeRateLimit: isPlainObject(options.upgradeRateLimit)
        ? options.upgradeRateLimit
        : {
            limit: toNonNegativeInt(options.upgradeRateLimit, DEFAULT_UPGRADE_RATE_LIMIT),
            windowMs: DEFAULT_UPGRADE_RATE_WINDOW_MS
          },

      // Shutdown
      closeCode: toPositiveInt(options.closeCode, 1001),
      closeReason: options.closeReason || 'RealtimeIO closing',

      ...options
    };

    this._emitter = new EventEmitter();
    this._emitter.setMaxListeners(this.options.maxListeners);

    this._namespaces = new Map(); // name -> Namespace
    this._globalMiddleware = [];

    // Reserved event plumbing used by WebRTC, STUN helpers, future system protocols.
    this._reservedInbound = new Set();
    this._reservedOutbound = new Set();

    this._plugins = [];
    this._connections = new Set(); // EventSocket
    this._attachedServers = new Map(); // httpServer -> upgrade handler

    this._closed = false;
    this._draining = false;
    this._upgradeLimiter = createUpgradeRateLimiter(this.options.upgradeRateLimit);

    this.stats = makeStats();

    /*
     * The root namespace is a mandatory internal runtime primitive used by
     * default broadcasts and compatibility helpers. Public namespace policy
     * must not prevent the engine itself from being constructed.
     *
     * External connections to "/" still pass through _assertNamespaceAllowed()
     * in _handleUpgrade() and _createSocket().
     */
    this._createNamespace('/', {
      internal: true
    });
  }

  // ---------------------------------------------------------------------------
  // Event API
  // ---------------------------------------------------------------------------

  on(event, fn) {
    this._emitter.on(event, fn);
    return this;
  }

  once(event, fn) {
    this._emitter.once(event, fn);
    return this;
  }

  off(event, fn) {
    this._emitter.off(event, fn);
    return this;
  }

  onAny(fn) {
    if (typeof fn !== 'function') return () => {};
    this._emitter.on('*', fn);
    return () => this._emitter.off('*', fn);
  }

  /**
   * Socket.IO-like default namespace broadcast.
   *
   * Internal lifecycle events are emitted via _emitInternal(), so app-level
   * io.emit('chat:message', data) remains a broadcast primitive.
   */
  emit(event, data, options = {}) {
    return this.of('/').emit(event, data, options);
  }

  // ---------------------------------------------------------------------------
  // Middleware / plugin API
  // ---------------------------------------------------------------------------

  use(fn) {
    if (typeof fn === 'function') {
      this._globalMiddleware.push(fn);
    }

    return this;
  }

  usePlugin(plugin) {
    if (!plugin) return this;

    this._plugins.push(plugin);

    try {
      if (typeof plugin.register === 'function') {
        plugin.register(this);
      }
    } catch (error) {
      this._handlePluginError(error, {
        plugin,
        hook: 'register'
      });
    }

    // Patch namespaces that already exist.
    for (const ns of this._namespaces.values()) {
      this._callPlugin('onNamespace', {
        nsp: ns,
        namespace: ns,
        io: this
      }, { plugin });
    }

    return this;
  }

  reserveEvents(events, { inbound = true, outbound = true } = {}) {
    const arr = Array.isArray(events) || events instanceof Set
      ? Array.from(events)
      : [events];

    for (const e of arr) {
      if (typeof e !== 'string') continue;
      if (inbound) this._reservedInbound.add(e);
      if (outbound) this._reservedOutbound.add(e);
    }

    // Refresh namespace protocol options because reserved events changed.
    for (const ns of this._namespaces.values()) {
      ns._protocolOptions = {
        ...(this.options.protocolOptions || {}),
        allowReservedEvents: true,
        reservedEvents: [
          ...Array.from(this._reservedInbound),
          ...Array.from(this._reservedOutbound)
        ]
      };
    }

    return this;
  }

  // ---------------------------------------------------------------------------
  // Namespace API
  // ---------------------------------------------------------------------------

  of(name) {
    return this._createNamespace(name);
  }

  /**
   * Create a namespace without confusing the mandatory internal root namespace
   * with the public namespace admission policy.
   *
   * @param {string} name
   * @param {{internal?: boolean}} [options]
   * @returns {Namespace}
   */
  _createNamespace(name, options = {}) {
    const n = normalizeNamespace(name);
    const internalRoot =
      options.internal === true &&
      n === '/';

    if (this._namespaces.has(n)) {
      return this._namespaces.get(n);
    }

    if (!internalRoot) {
      this._assertNamespaceAllowed(n, {
        creating: true
      });
    }

    /*
     * maxNamespaces governs application namespaces. The mandatory internal
     * root namespace does not consume an application namespace slot.
     */
    let applicationNamespaces = 0;

    for (const namespace of this._namespaces.keys()) {
      if (namespace !== '/') applicationNamespaces++;
    }

    if (
      !internalRoot &&
      this.options.maxNamespaces > 0 &&
      applicationNamespaces >= this.options.maxNamespaces
    ) {
      throw createError(
        'MAX_NAMESPACES_EXCEEDED',
        `RealtimeIO maxNamespaces exceeded (${this.options.maxNamespaces}).`,
        {
          namespace: n,
          applicationNamespaces
        }
      );
    }

    const ns = new Namespace(this, n);

    this._namespaces.set(n, ns);
    this.stats.namespacesCreated++;

    this._emitInternal('namespace', {
      namespace: n,
      nsp: ns,
      internal: internalRoot,
      at: now()
    });

    this._callPlugin('onNamespace', {
      nsp: ns,
      namespace: ns,
      io: this,
      internal: internalRoot
    });

    return ns;
  }

  hasNamespace(name) {
    return this._namespaces.has(normalizeNamespace(name));
  }

  namespaces() {
    return Array.from(this._namespaces.keys());
  }

  deleteNamespace(name, options = {}) {
    const n = normalizeNamespace(name);
    if (n === '/') return false;

    const ns = this._namespaces.get(n);
    if (!ns) return false;

    ns.close(
      options.code || this.options.closeCode,
      options.reason || 'Namespace removed'
    );

    this._namespaces.delete(n);
    this.stats.namespacesDeleted++;

    this._emitInternal('namespace:delete', {
      namespace: n,
      at: now()
    });

    return true;
  }

  to(room) {
    return this.of('/').to(room);
  }

  except(socketOrSockets) {
    return this.of('/').except(socketOrSockets);
  }

  // ---------------------------------------------------------------------------
  // Server attach / detach
  // ---------------------------------------------------------------------------

  /**
   * Standalone mode: attach directly to an HTTP server's upgrade event.
   */
  attach(server) {
    if (!server || typeof server.on !== 'function') {
      throw createError('BAD_SERVER', 'RealtimeIO.attach(server) requires an HTTP server/EventEmitter.');
    }

    if (this._attachedServers.has(server)) {
      return this;
    }

    const onUpgrade = (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    };

    server.on('upgrade', onUpgrade);
    this._attachedServers.set(server, onUpgrade);

    this._emitInternal('attach', {
      server,
      at: now()
    });

    this._callPlugin('onAttach', {
      io: this,
      server
    });

    return this;
  }

  detach(server) {
    const handler = this._attachedServers.get(server);
    if (!handler) return false;

    if (typeof server.off === 'function') {
      server.off('upgrade', handler);
    } else if (typeof server.removeListener === 'function') {
      server.removeListener('upgrade', handler);
    }

    this._attachedServers.delete(server);

    this._emitInternal('detach', {
      server,
      at: now()
    });

    return true;
  }

  matchesUpgrade(req) {
    const upgrade = String(req?.headers?.upgrade || '').trim().toLowerCase();
    if (upgrade && upgrade !== 'websocket') return false;
    const parsed = safeParseUrl(req?.url || '/');
    return this._matchesPath(parsed.pathname);
  }

  handleUpgrade(req, socket, head) {
    if (!this.matchesUpgrade(req)) return false;
    this._handleUpgrade(req, socket, head);
    return true;
  }

  beginDrain(options = {}) {
    if (this._draining || this._closed) return this;
    this._draining = true;
    this._emitInternal('draining', {
      deadline: options.deadline || null,
      connections: this._connections.size,
      at: now()
    });
    return this;
  }

  waitForIdle(timeoutMs = 0) {
    if (this._connections.size === 0) return Promise.resolve(this);
    const idle = new Promise((resolve) => this._emitter.once('idle', () => resolve(this)));
    if (!(Number(timeoutMs) > 0)) return idle;
    return Promise.race([
      idle,
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(createError('IDLE_TIMEOUT', 'Timed out waiting for WebSocket connections to close.', { timeoutMs: Number(timeoutMs) })), Number(timeoutMs));
        timer.unref?.();
      })
    ]);
  }

  health() {
    return {
      ok: !this._closed,
      live: !this._closed,
      ready: !this._closed && !this._draining,
      draining: this._draining,
      closed: this._closed,
      connections: this._connections.size,
      namespaces: this._namespaces.size,
      attachedServers: this._attachedServers.size,
      stats: { ...this.stats },
    };
  }

  // ---------------------------------------------------------------------------
  // Connection ingestion
  // ---------------------------------------------------------------------------

  /**
   * Integrated mode: accept an already-upgraded WebSocketConnection.
   * Returns socket immediately; middleware runs async and inbound is buffered
   * until authorization succeeds.
   */
  plug(coreConn, req = null) {
    if (this._closed) {
      try {
        coreConn.close?.(1001, 'RealtimeIO closed');
      } catch (_) {}
      return null;
    }

    if (!this._canAcceptConnection()) {
      try {
        coreConn.close?.(1013, 'Connection capacity reached');
      } catch (_) {}
      this.stats.upgradeRejected++;
      return null;
    }

    const socket = this._createSocket(coreConn, req);
    if (!socket) return null;

    this._connections.add(socket);
    this.stats.socketsCreated++;
    this._syncActiveConnectionStats();

    this._authorize(socket).catch((error) => {
      this._rejectSocket(socket, error);
    });

    return socket;
  }

  _handleUpgrade(req, socket, head) {
    this.stats.upgrades++;

    if (this._closed || this._draining) {
      this.stats.upgradeRejected++;
      this._rejectUpgrade(socket, 503, this._closed ? 'RealtimeIO closed' : 'RealtimeIO draining');
      return;
    }

    const parsed = safeParseUrl(req?.url || '/');

    if (!this._matchesPath(parsed.pathname)) {
      return;
    }

    const rateKey = socketAddress(req) || header(req, 'x-forwarded-for') || 'unknown';
    if (!this._upgradeLimiter.hit(rateKey)) {
      this.stats.upgradeRejected++;
      this._rejectUpgrade(socket, 429, 'Too Many Requests');
      this._emitInternal('upgrade:rejected', {
        reason: 'rate-limit',
        address: rateKey,
        pathname: parsed.pathname,
        at: now()
      });
      return;
    }

    if (!this._canAcceptConnection()) {
      this.stats.upgradeRejected++;
      this._rejectUpgrade(socket, 503, 'Connection capacity reached');
      this._emitInternal('upgrade:rejected', {
        reason: 'capacity',
        pathname: parsed.pathname,
        at: now()
      });
      return;
    }

    // let namespace;

    // try {
    //   namespace = this._resolveNamespace(req, parsed);
    //   this._assertNamespaceAllowed(namespace, { creating: false });
    // } catch (error) {
    //   this.stats.upgradeRejected++;
    //   this._rejectUpgrade(socket, 403, error.message || 'Namespace rejected');
    //   this._handleError(error, {
    //     phase: 'upgrade:namespace',
    //     pathname: parsed.pathname
    //   });
    //   return;
    // }

        let namespace = '/';

    try {
      namespace =
        this._resolveNamespace(
          req,
          parsed,
        );

      this._assertNamespaceAllowed(
        namespace,
        {
          creating: false,
        },
      );
    } catch (error) {
      const namespaceQueryKey =
        this.options
          .namespaceQueryKey ||
        'nsp';

      const rejection = {
        reason:
          'namespace-policy',

        code:
          error?.code ||
          'NAMESPACE_REJECTED',

        namespace:
          error?.namespace ||
          namespace ||
          '/',

        pathname:
          parsed.pathname,

        address:
          socketAddress(req),

        origin:
          header(
            req,
            'origin',
          ) ||
          null,

        userAgent:
          header(
            req,
            'user-agent',
          ) ||
          null,

        namespaceQueryKey,

        namespaceQueryPresent:
          Boolean(
            parsed.query?.[
              namespaceQueryKey
            ] ||
            parsed.query?.ns ||
            parsed.query?.namespace,
          ),

        at:
          now(),
      };

      this.stats.upgradeRejected++;

      this._rejectUpgrade(
        socket,
        403,
        error?.message ||
        'Namespace rejected',
      );

      /*
       * Admission rejections belong to the observable rejection stream, not
       * the internal error stream.
       */
      this._emitInternal(
        'upgrade:rejected',
        rejection,
      );

      /*
       * Preserve genuine implementation failures. Known policy denials are
       * already completely represented by upgrade:rejected.
       */
      if (
        !isNamespaceAdmissionError(
          error,
        )
      ) {
        this._handleError(
          error,
          {
            ...rejection,
            phase:
              'upgrade:namespace',
          },
        );
      }

      return;
    }

    this._emitInternal('upgrade', {
      req,
      namespace,
      pathname: parsed.pathname,
      address: socketAddress(req),
      at: now()
    });

    this._callPlugin('onUpgrade', {
      io: this,
      req,
      namespace,
      pathname: parsed.pathname,
      address: socketAddress(req)
    });

    const extensions = handleUpgrade(req, socket, head, this.options);
    if (extensions === null) {
      this.stats.upgradeRejected++;
      return;
    }

    this.stats.upgradeAccepted++;

    const ws = new WebSocketConnection(socket, head, extensions, this.options);
    this.plug(ws, req);
  }

  _createSocket(coreConn, req) {
    const nspName = this._resolveNamespace(req);

    /*
     * plug() can be used by Unified after another layer performs the RFC6455
     * upgrade, so it must enforce the same public namespace policy as
     * _handleUpgrade(). This also ensures that creating the internal root
     * namespace never exposes "/" to clients unless it is explicitly allowed.
     */
    // try {
    //   this._assertNamespaceAllowed(nspName, {
    //     creating: false
    //   });
    // } catch (error) {
    //   try {
    //     coreConn.close?.(
    //       1008,
    //       error?.message ||
    //         'Namespace rejected'
    //     );
    //   } catch (_) {}

    //   this.stats.upgradeRejected++;

    //   this._emitInternal('upgrade:rejected', {
    //     reason: 'namespace-policy',
    //     namespace: nspName,
    //     at: now()
    //   });

    //   this._handleError(error, {
    //     phase: 'createSocket:namespace-policy',
    //     namespace: nspName
    //   });

    //   return null;
    // }

        try {
      this._assertNamespaceAllowed(
        nspName,
        {
          creating: false,
        },
      );
    } catch (error) {
      try {
        coreConn.close?.(
          1008,
          error?.message ||
          'Namespace rejected',
        );
      } catch {}

      const rejection = {
        reason:
          'namespace-policy',

        code:
          error?.code ||
          'NAMESPACE_REJECTED',

        namespace:
          error?.namespace ||
          nspName,

        pathname:
          safeParseUrl(
            req?.url ||
            '/',
          ).pathname,

        origin:
          header(
            req,
            'origin',
          ) ||
          null,

        userAgent:
          header(
            req,
            'user-agent',
          ) ||
          null,

        at:
          now(),
      };

      this.stats.upgradeRejected++;

      this._emitInternal(
        'upgrade:rejected',
        rejection,
      );

      if (
        !isNamespaceAdmissionError(
          error,
        )
      ) {
        this._handleError(
          error,
          {
            ...rejection,

            phase:
              'createSocket:' +
              'namespace-policy',
          },
        );
      }

      return null;
    }

    const nsExists = this._namespaces.has(nspName);

    if (!nsExists && !this.options.dynamicNamespaces) {
      try {
        coreConn.close?.(1008, 'Unknown namespace');
      } catch (_) {}

      this.stats.upgradeRejected++;

      this._emitInternal('upgrade:rejected', {
        reason: 'unknown-namespace',
        namespace: nspName,
        at: now()
      });

      return null;
    }

    let nsp;

    try {
      nsp = this.of(nspName);
    } catch (error) {
      try {
        coreConn.close?.(1008, error.message || 'Namespace rejected');
      } catch (_) {}

      this._handleError(error, {
        phase: 'createSocket:namespace',
        namespace: nspName
      });

      return null;
    }

    const socketOptions = isPlainObject(this.options.eventSocket)
      ? this.options.eventSocket
      : (
          isPlainObject(this.options.socket)
            ? this.options.socket
            : {}
        );

    const socket = new EventSocket(coreConn, nsp.rooms, {
      ...socketOptions,

      paused: true,

      protocolOptions: {
        ...(this.options.protocolOptions || {}),
        ...(socketOptions.protocolOptions || {}),
        allowReservedEvents: true,
        reservedEvents: [
          ...Array.from(this._reservedInbound),
          ...Array.from(this._reservedOutbound)
        ]
      },

      reservedInbound: this._reservedInbound,
      reservedOutbound: this._reservedOutbound,

      onReserved: (event, data, ack) => {
        return this._dispatchReserved(nsp, socket, event, data, ack);
      }
    });

    // Compatibility / DX metadata.
    socket.server = this;
    socket.io = this;
    socket.nsp = nsp;
    socket.namespace = nsp.name;
    socket.request = req || null;
    socket.handshake = this._makeHandshake(req);
    socket.data = Object.create(null);
    socket.connectedAt = now();

    try {
      socket.join(socket.id);
    } catch (_) {}

    const onDisconnect = (code = 1006, reason = 'Disconnected') => {
      this._handleSocketDisconnect(nsp, socket, code, reason);
    };

    socket.once?.('disconnect', onDisconnect);

    if (coreConn && typeof coreConn.once === 'function') {
      coreConn.once('close', (code, reason) => {
        onDisconnect(code, reason);
      });

      coreConn.once('error', (error) => {
        this._handleError(error, {
          namespace: nsp.name,
          socketId: socket.id,
          phase: 'core:error'
        });
      });
    }

    if (typeof socket.on === 'function') {
      socket.on('error', (error) => {
        this._handleError(error, {
          namespace: nsp.name,
          socketId: socket.id,
          phase: 'socket:error'
        });
      });
    }

    return socket;
  }

  _makeHandshake(req) {
    if (!req) {
      return {
        time: now(),
        headers: Object.create(null),
        query: Object.create(null),
        address: null,
        origin: null,
        userAgent: null
      };
    }

    const parsed = safeParseUrl(req.url);

    return {
      time: now(),
      headers: req.headers || Object.create(null),
      query: parsed.query,
      pathname: parsed.pathname,
      address: socketAddress(req),
      origin: header(req, 'origin'),
      userAgent: header(req, 'user-agent')
    };
  }

  async _authorize(socket) {
    const nsp = socket.nsp;

    if (!nsp || nsp._closed) {
      throw createError('NAMESPACE_CLOSED', 'Namespace is closed.');
    }

    const chain = [
      ...this._globalMiddleware,
      ...(nsp._middleware || [])
    ];

    for (const fn of chain) {
      this.stats.middlewareRuns++;

      await this._runMiddleware(fn, socket);
    }

    nsp.sockets.set(socket.id, socket);

    nsp.stats.connections++;
    this.stats.connections++;

    this._syncActiveConnectionStats();

    this._callPlugin('onSocket', {
      io: this,
      nsp,
      namespace: nsp,
      socket
    });

    this._callPlugin('onConnect', {
      io: this,
      nsp,
      namespace: nsp,
      socket
    });

    try {
      socket.resume?.();
    } catch (error) {
      this._handleError(error, {
        namespace: nsp.name,
        socketId: socket.id,
        phase: 'socket:resume'
      });
    }

    nsp._emitConnection(socket);

    this._emitInternal('connection', socket);
    this._emitInternal('socket:connection', {
      socket,
      socketId: socket.id,
      namespace: nsp.name,
      handshake: socket.handshake,
      at: now()
    });
  }

  _runMiddleware(fn, socket) {
    if (typeof fn !== 'function') return Promise.resolve();

    const middlewarePromise = (() => {
      if (fn.length >= 2) {
        return new Promise((resolve, reject) => {
          let settled = false;

          const next = (err) => {
            if (settled) return;
            settled = true;

            if (err) reject(err);
            else resolve();
          };

          try {
            fn(socket, next);
          } catch (error) {
            reject(error);
          }
        });
      }

      try {
        return Promise.resolve(fn(socket));
      } catch (error) {
        return Promise.reject(error);
      }
    })();

    return withTimeout(
      middlewarePromise,
      this.options.middlewareTimeoutMs,
      () => {
        this.stats.middlewareTimeouts++;
      }
    ).catch((error) => {
      this.stats.middlewareErrors++;

      this._emitInternal('middleware:error', {
        error,
        socket,
        socketId: socket?.id || null,
        namespace: socket?.nsp?.name || null,
        at: now()
      });

      throw error;
    });
  }

  _rejectSocket(socket, error) {
    const nsp = socket?.nsp || null;

    this._handleError(error, {
      namespace: nsp?.name || null,
      socketId: socket?.id || null,
      phase: 'authorize'
    });

    try {
      socket?.disconnect?.(1008, error?.message || 'Unauthorized');
    } catch (_) {
      try {
        socket?.conn?.close?.(1008, 'Unauthorized');
      } catch (_) {}
    }

    if (nsp && socket?.id) {
      nsp.sockets.delete(socket.id);
    }

    this._connections.delete(socket);
    this._syncActiveConnectionStats();
  }

  _handleSocketDisconnect(nsp, socket, code = 1006, reason = 'Disconnected') {
    if (!socket) return;

    const existed = this._connections.delete(socket);

    if (nsp && socket.id) {
      nsp.sockets.delete(socket.id);

      try {
        nsp.rooms.leaveAll?.(socket);
      } catch (_) {}
    }

    if (existed) {
      this.stats.disconnects++;
      if (nsp) nsp.stats.disconnects++;
    }

    this._syncActiveConnectionStats();

    this._callPlugin('onDisconnect', {
      io: this,
      nsp,
      namespace: nsp,
      socket,
      code,
      reason
    });

    if (nsp) {
      nsp._emitDisconnect(socket, code, reason);
    }

    this._emitInternal('disconnect', socket, code, reason);
    this._emitInternal('socket:disconnect', {
      socketId: socket.id || null,
      namespace: nsp?.name || null,
      code,
      reason,
      at: now()
    });
  }

  // ---------------------------------------------------------------------------
  // Reserved event dispatch
  // ---------------------------------------------------------------------------

  _dispatchReserved(nsp, socket, event, data, ack) {
    this.stats.reservedEvents++;

    let handled = false;

    for (const p of this._plugins) {
      if (typeof p.onReserved !== 'function') continue;

      try {
        const result = p.onReserved({
          io: this,
          nsp,
          namespace: nsp,
          socket,
          event,
          data,
          ack
        });

        if (result === true) {
          handled = true;
          break;
        }

        if (result && typeof result.then === 'function') {
          handled = true;

          result
            .then((value) => {
              if (value === false && typeof ack === 'function') {
                ack({
                  ok: false,
                  code: 'UNHANDLED_RESERVED_EVENT',
                  event
                });
              }
            })
            .catch((error) => {
              this._handlePluginError(error, {
                plugin: p,
                hook: 'onReserved',
                event,
                socketId: socket?.id || null,
                namespace: nsp?.name || null
              });

              if (typeof ack === 'function') {
                ack({
                  ok: false,
                  code: 'RESERVED_EVENT_ERROR',
                  event,
                  message: error?.message || String(error)
                });
              }
            });

          break;
        }
      } catch (error) {
        this._handlePluginError(error, {
          plugin: p,
          hook: 'onReserved',
          event,
          socketId: socket?.id || null,
          namespace: nsp?.name || null
        });
      }
    }

    if (!handled) {
      this.stats.unhandledReservedEvents++;

      if (typeof ack === 'function') {
        try {
          ack({
            ok: false,
            code: 'UNHANDLED_RESERVED_EVENT',
            event
          });
        } catch (_) {}
      }
    }

    return handled;
  }

  // ---------------------------------------------------------------------------
  // Policy helpers
  // ---------------------------------------------------------------------------

  _matchesPath(pathname) {
    const base = normalizePath(this.options.path || '/');
    const p = normalizePath(pathname || '/');

    if (base === '/') return true;
    return p === base || p.startsWith(base + '/');
  }

  _resolveNamespace(req, parsed = null) {
    const info = parsed || safeParseUrl(req?.url || '/');

    const qKey = this.options.namespaceQueryKey || 'nsp';
    const fromQuery =
      info.query[qKey] ||
      info.query.ns ||
      info.query.namespace ||
      null;

    const base = normalizePath(this.options.path || '/');

    let nsp = fromQuery;

    if (!nsp && this.options.allowNamespaceFromPath !== false) {
      if (base !== '/' && info.pathname.startsWith(base)) {
        nsp = info.pathname.slice(base.length) || '/';
      } else {
        nsp = info.pathname || '/';
      }
    }

    if (!nsp) nsp = '/';

    return normalizeNamespace(nsp);
  }

  _assertNamespaceAllowed(namespace, { creating = false } = {}) {
    const n = normalizeNamespace(namespace);

    if (isDeniedByList(n, this.options.deniedNamespaces)) {
      throw createError('NAMESPACE_DENIED', `Namespace "${n}" is denied.`, {
        namespace: n
      });
    }

    if (!isAllowedByList(n, this.options.allowedNamespaces)) {
      throw createError('NAMESPACE_NOT_ALLOWED', `Namespace "${n}" is not allowed.`, {
        namespace: n
      });
    }

    if (!creating && !this.options.dynamicNamespaces && !this._namespaces.has(n)) {
      throw createError('UNKNOWN_NAMESPACE', `Namespace "${n}" is not registered.`, {
        namespace: n
      });
    }

    return true;
  }

  _assertCanEmit(event, options = {}) {
    if (options.allowReserved === true) return true;

    if (this._reservedOutbound.has(event)) {
      throw createError('RESERVED_EVENT', `Event "${event}" is reserved and cannot be emitted directly.`, {
        event
      });
    }

    return true;
  }

  _canAcceptConnection() {
    return (
      !this.options.maxConnections ||
      this._connections.size < this.options.maxConnections
    );
  }

  _syncActiveConnectionStats() {
    this.stats.activeConnections = this._connections.size;

    if (this._connections.size > this.stats.maxConcurrentConnections) {
      this.stats.maxConcurrentConnections = this._connections.size;
    }
    if (this._connections.size === 0) this._emitter.emit('idle');
  }

  _rejectUpgrade(socket, statusCode, message) {
    try {
      const reason = String(message || 'Rejected');
      const payload = Buffer.from(reason);

      socket.write(
        `HTTP/1.1 ${statusCode} ${reason}\r\n` +
        `Content-Type: text/plain; charset=utf-8\r\n` +
        `Content-Length: ${payload.length}\r\n` +
        `Connection: close\r\n` +
        `\r\n`
      );

      socket.write(payload);
      socket.destroy();
    } catch (_) {
      try {
        socket.destroy();
      } catch (_) {}
    }
  }

  // ---------------------------------------------------------------------------
  // Observability / metrics
  // ---------------------------------------------------------------------------

  snapshot() {
    const namespaces = Object.create(null);

    for (const [name, ns] of this._namespaces) {
      namespaces[name] = ns.snapshot();
    }

    return {
      closed: this._closed,
      options: {
        path: this.options.path,
        dynamicNamespaces: this.options.dynamicNamespaces,
        allowNamespaceFromPath: this.options.allowNamespaceFromPath,
        maxConnections: this.options.maxConnections,
        maxNamespaces: this.options.maxNamespaces,
        middlewareTimeoutMs: this.options.middlewareTimeoutMs
      },
      attachedServers: this._attachedServers.size,
      namespaces: Object.keys(namespaces),
      namespaceCount: this._namespaces.size,
      connections: this._connections.size,
      middleware: this._globalMiddleware.length,
      plugins: this._plugins.map((plugin) => plugin?.name || plugin?.constructor?.name || 'anonymous'),
      reservedInbound: Array.from(this._reservedInbound),
      reservedOutbound: Array.from(this._reservedOutbound),
      upgradeRateLimit: this._upgradeLimiter.snapshot(),
      stats: { ...this.stats },
      namespaceDetails: namespaces
    };
  }

  metrics() {
    const s = this.stats;

    return [
      '# TYPE rawnode_ws_connections gauge',
      `rawnode_ws_connections ${this._connections.size}`,
      '# TYPE rawnode_ws_namespaces gauge',
      `rawnode_ws_namespaces ${this._namespaces.size}`,
      '# TYPE rawnode_ws_upgrades_total counter',
      `rawnode_ws_upgrades_total ${s.upgrades}`,
      '# TYPE rawnode_ws_upgrade_rejected_total counter',
      `rawnode_ws_upgrade_rejected_total ${s.upgradeRejected}`,
      '# TYPE rawnode_ws_connections_total counter',
      `rawnode_ws_connections_total ${s.connections}`,
      '# TYPE rawnode_ws_disconnects_total counter',
      `rawnode_ws_disconnects_total ${s.disconnects}`,
      '# TYPE rawnode_ws_broadcasts_total counter',
      `rawnode_ws_broadcasts_total ${s.broadcasts}`,
      '# TYPE rawnode_ws_room_broadcasts_total counter',
      `rawnode_ws_room_broadcasts_total ${s.roomBroadcasts}`,
      '# TYPE rawnode_ws_broadcast_bytes_total counter',
      `rawnode_ws_broadcast_bytes_total ${s.broadcastBytes}`,
      '# TYPE rawnode_ws_middleware_errors_total counter',
      `rawnode_ws_middleware_errors_total ${s.middlewareErrors}`,
      '# TYPE rawnode_ws_plugin_errors_total counter',
      `rawnode_ws_plugin_errors_total ${s.pluginErrors}`,
      '# TYPE rawnode_ws_errors_total counter',
      `rawnode_ws_errors_total ${s.errors}`
    ].join('\n') + '\n';
  }

  _emitInternal(event, payload, ...rest) {
    if (!this.options.observable && event !== 'connection' && event !== 'disconnect') {
      return;
    }

    try {
      this._emitter.emit(event, payload, ...rest);
      this._emitter.emit('*', event, payload, ...rest);
    } catch (error) {
      this._handleError(error, {
        event,
        phase: 'emitInternal'
      });
    }
  }

  _handleError(error, context = null) {
    this.stats.errors++;

    const payload = {
      error,
      message: error?.message || String(error),
      code: error?.code || null,
      context: context || null,
      at: now()
    };

    try {
      this._emitter.emit('error', payload);
      this._emitter.emit('*', 'error', payload);
    } catch (_) {}

    this._callPlugin('onError', {
      io: this,
      error,
      context
    });

    const hook = this.options.hooks?.error;
    if (typeof hook === 'function') {
      try {
        hook(error, context);
      } catch (_) {}
    }
  }

  _handlePluginError(error, context = {}) {
    this.stats.pluginErrors++;

    this._emitInternal('plugin:error', {
      error,
      message: error?.message || String(error),
      context,
      at: now()
    });

    this._handleError(error, {
      ...context,
      phase: 'plugin'
    });
  }

  _callPlugin(hook, payload, options = {}) {
    const plugins = options.plugin ? [options.plugin] : this._plugins;

    for (const p of plugins) {
      if (!p || typeof p[hook] !== 'function') continue;

      try {
        const result = p[hook](payload);

        if (result && typeof result.then === 'function') {
          result.catch((error) => {
            this._handlePluginError(error, {
              plugin: p,
              hook
            });
          });
        }
      } catch (error) {
        this._handlePluginError(error, {
          plugin: p,
          hook
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Shutdown
  // ---------------------------------------------------------------------------

  async close(options = {}) {
    if (this._closed) return this;

    this._closed = true;
    this._draining = true;
    this.stats.closes++;

    const code = options.code || this.options.closeCode || 1001;
    const reason = options.reason || this.options.closeReason || 'RealtimeIO closing';

    for (const [server, handler] of this._attachedServers) {
      try {
        if (typeof server.off === 'function') server.off('upgrade', handler);
        else server.removeListener?.('upgrade', handler);
      } catch (_) {}
    }

    this._attachedServers.clear();

    for (const socket of Array.from(this._connections)) {
      try {
        socket.disconnect?.(code, reason);
      } catch (_) {
        try {
          socket.conn?.close?.(code, reason);
        } catch (_) {}
      }
    }

    for (const ns of this._namespaces.values()) {
      ns.close(code, reason);
    }

    for (const plugin of this._plugins) {
      try {
        const result = plugin?.close?.();
        if (result && typeof result.then === 'function') {
          await result;
        }
      } catch (error) {
        this._handlePluginError(error, {
          plugin,
          hook: 'close'
        });
      }
    }

    this._connections.clear();
    this._syncActiveConnectionStats();
    this._upgradeLimiter.clear();

    this._emitInternal('close', {
      code,
      reason,
      at: now()
    });

    return this;
  }
}

export default RealtimeIO;
