'use strict';
// src/ws/skins/router/index.js

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

import { handleUpgrade } from '../../core/handshake.js';
import { WebSocketConnection } from '../../core/connection.js';
import { pack, unpack } from '../events/protocol.js';

/**
 * RawNode ExpressSkin
 * ---------------------------------------------------------------------------
 * Express-style WebSocket application/router skin.
 *
 * Compatibility preserved:
 * - new ExpressSkin(httpServer?, options?)
 * - app.use(fn)
 * - app.ws(path, ...middleware, handler)
 * - app.on('connection', fn)
 *
 * Enterprise additions:
 * - route params
 * - wildcard routes
 * - route builders
 * - groups / prefixes / namespace aliases
 * - named routes
 * - path-scoped middleware
 * - middleware timeouts
 * - route rate limits
 * - connection limits
 * - Socket.IO-like socket helpers
 * - rooms / broadcasting
 * - snapshots / metrics / health
 * - graceful attach / detach / close
 */

export const EXPRESS_SKIN_VERSION = '2.0.0';

const DEFAULT_OPTIONS = Object.freeze({
  allowedOrigins: null,
  compress: false,

  middlewareTimeoutMs: 15_000,

  maxConnections: 0,
  maxConnectionsPerRoute: 0,
  maxConnectionsPerIp: 0,

  closeUnauthorizedCode: 1008,
  closeUnauthorizedReason: 'Unauthorized',

  closeNotFoundStatus: 404,
  closeNotFoundReason: 'Not Found',

  closeOverloadedStatus: 503,
  closeOverloadedReason: 'Service Unavailable',

  ackTimeoutMs: 30_000,

  observable: true,
  debug: false,
  logger: null,
  metrics: null,
  hooks: null,

  protocolOptions: null
});

const RESERVED_EVENTS = new Set([
  '__ack__',
  'connect',
  'disconnect',
  'error',
  'close',
  'newListener',
  'removeListener'
]);

function now() {
  return Date.now();
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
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

function normalizePath(path) {
  let value = String(path || '/').trim();

  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;

  value = value.replace(/\/{2,}/g, '/');

  if (value.length > 1 && value.endsWith('/')) {
    value = value.slice(0, -1);
  }

  return value || '/';
}

function joinPaths(...parts) {
  const joined = parts
    .filter((part) => part !== null && part !== undefined && String(part).trim() !== '')
    .map((part) => String(part).trim())
    .join('/');

  return normalizePath(joined.replace(/\/{2,}/g, '/'));
}

function safeParseUrl(reqUrl) {
  try {
    const url = new URL(reqUrl || '/', 'http://localhost');
    const query = Object.create(null);

    for (const [key, value] of url.searchParams.entries()) {
      query[key] = value;
    }

    return {
      pathname: normalizePath(url.pathname || '/'),
      query,
      searchParams: url.searchParams
    };
  } catch {
    return {
      pathname: '/',
      query: Object.create(null),
      searchParams: new URLSearchParams()
    };
  }
}

function remoteAddressOf(req, socket = null) {
  const forwarded = req?.headers?.['x-forwarded-for'];

  if (forwarded) {
    const first = String(forwarded).split(',')[0]?.trim();
    if (first) return first;
  }

  return req?.socket?.remoteAddress ||
    socket?.remoteAddress ||
    socket?.raw?.remoteAddress ||
    'unknown';
}

function makeError(message, code, extra = null) {
  const err = new Error(message);
  err.code = code;

  if (extra && typeof extra === 'object') {
    Object.assign(err, extra);
  }

  return err;
}

function normalizeOptions(options = {}) {
  const raw = isPlainObject(options) ? options : Object.create(null);

  return {
    ...DEFAULT_OPTIONS,
    ...raw,

    middlewareTimeoutMs: toNonNegativeInt(
      raw.middlewareTimeoutMs,
      DEFAULT_OPTIONS.middlewareTimeoutMs
    ),

    maxConnections: toNonNegativeInt(raw.maxConnections, DEFAULT_OPTIONS.maxConnections),
    maxConnectionsPerRoute: toNonNegativeInt(raw.maxConnectionsPerRoute, DEFAULT_OPTIONS.maxConnectionsPerRoute),
    maxConnectionsPerIp: toNonNegativeInt(raw.maxConnectionsPerIp, DEFAULT_OPTIONS.maxConnectionsPerIp),

    ackTimeoutMs: toPositiveInt(raw.ackTimeoutMs, DEFAULT_OPTIONS.ackTimeoutMs),

    protocolOptions: isPlainObject(raw.protocolOptions)
      ? raw.protocolOptions
      : Object.create(null),

    hooks: isPlainObject(raw.hooks) ? raw.hooks : null,

    observable: raw.observable !== false,
    debug: raw.debug === true
  };
}

function compileRoute(path, constraints = Object.create(null)) {
  const keys = [];
  const normalized = normalizePath(path);

  if (normalized === '/') {
    return {
      regex: /^\/$/,
      keys,
      score: 1000
    };
  }

  const segments = normalized.split('/').filter(Boolean);
  let pattern = '^';
  let score = 0;

  for (const segment of segments) {
    pattern += '/';

    if (segment === '*') {
      keys.push('wildcard');
      pattern += '(.*)';
      score += 1;
      continue;
    }

    if (segment.startsWith(':')) {
      const rawName = segment.slice(1);
      const optional = rawName.endsWith('?');
      const name = optional ? rawName.slice(0, -1) : rawName;

      keys.push(name);

      const constraint = constraints[name];
      const source = constraint instanceof RegExp
        ? constraint.source
        : typeof constraint === 'string'
          ? constraint
          : '[^/]+';

      pattern += optional ? `(${source})?` : `(${source})`;
      score += 10;
      continue;
    }

    pattern += escapeRegExp(segment);
    score += 100;
  }

  pattern += '$';

  return {
    regex: new RegExp(pattern),
    keys,
    score
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchRoute(route, pathname) {
  const match = route.regex.exec(pathname);

  if (!match) return null;

  const params = Object.create(null);

  for (let i = 0; i < route.keys.length; i++) {
    const key = route.keys[i];
    const value = match[i + 1];

    if (value !== undefined) {
      params[key] = safeDecode(value);
    }
  }

  return params;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function mergeRouteOptions(base, extra) {
  return {
    ...(isPlainObject(base) ? base : {}),
    ...(isPlainObject(extra) ? extra : {})
  };
}

function isRoutePathLike(value) {
  return typeof value === 'string' && value.trim().startsWith('/');
}

function normalizeRouteAliasMeta(alias, extra = null) {
  return {
    alias,
    method: 'GET',
    websocket: true,
    ...(isPlainObject(extra) ? extra : {})
  };
}

function responseLine(statusCode, message) {
  const code = Number.isInteger(statusCode) ? statusCode : 400;
  const reason = String(message || 'Bad Request').replace(/[\r\n]/g, ' ').trim() || 'Bad Request';

  return `HTTP/1.1 ${code} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`;
}

function abortRawSocket(socket, statusCode, message) {
  try {
    if (socket && socket.writable !== false && socket.destroyed !== true) {
      socket.write(responseLine(statusCode, message));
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

function packet(event, data, protocolOptions = Object.create(null)) {
  try {
    return pack(event, data, null, {
      allowReservedEvents: true,
      ...protocolOptions
    });
  } catch {
    return JSON.stringify([event, data]);
  }
}

class FixedWindowRateLimiter {
  constructor(options = {}) {
    this.enabled = options !== false && options !== null && options !== undefined;
    this.max = toNonNegativeInt(options.max ?? options.limit ?? options.maxPerWindow, 0);
    this.windowMs = toPositiveInt(options.windowMs, 1000);
    this.maxKeys = toPositiveInt(options.maxKeys, 50_000);
    this.map = new Map();
    this.sweepEvery = 2048;
    this.counter = 0;
  }

  take(key, timestamp = now()) {
    if (!this.enabled || this.max <= 0) return true;

    const id = String(key || 'unknown');
    let entry = this.map.get(id);

    if (!entry || timestamp >= entry.resetAt) {
      entry = {
        count: 0,
        resetAt: timestamp + this.windowMs
      };

      this.map.set(id, entry);
    }

    entry.count++;

    if ((++this.counter % this.sweepEvery) === 0) {
      this.sweep(timestamp);
    }

    return entry.count <= this.max;
  }

  sweep(timestamp = now()) {
    for (const [key, entry] of this.map) {
      if (timestamp >= entry.resetAt) {
        this.map.delete(key);
      }

      if (this.map.size <= this.maxKeys) break;
    }

    while (this.map.size > this.maxKeys) {
      const first = this.map.keys().next().value;
      this.map.delete(first);
    }
  }

  snapshot() {
    return {
      enabled: this.enabled && this.max > 0,
      keys: this.map.size,
      max: this.max,
      windowMs: this.windowMs,
      maxKeys: this.maxKeys
    };
  }

  clear() {
    this.map.clear();
  }
}

class ExpressRoomRegistry {
  constructor() {
    this.rooms = new Map();
    this.socketRooms = new Map();
  }

  join(room, socket) {
    const name = String(room ?? '').trim();
    if (!name || !socket) return false;

    if (!this.rooms.has(name)) this.rooms.set(name, new Set());
    this.rooms.get(name).add(socket);

    if (!this.socketRooms.has(socket.id)) this.socketRooms.set(socket.id, new Set());
    this.socketRooms.get(socket.id).add(name);

    return true;
  }

  leave(room, socket) {
    const name = String(room ?? '').trim();
    if (!name || !socket) return false;

    const set = this.rooms.get(name);
    if (set) {
      set.delete(socket);
      if (set.size === 0) this.rooms.delete(name);
    }

    const joined = this.socketRooms.get(socket.id);
    if (joined) {
      joined.delete(name);
      if (joined.size === 0) this.socketRooms.delete(socket.id);
    }

    return true;
  }

  leaveAll(socket) {
    if (!socket) return false;

    const rooms = this.socketRooms.get(socket.id);
    if (!rooms) return true;

    for (const room of Array.from(rooms)) {
      this.leave(room, socket);
    }

    return true;
  }

  members(room) {
    return Array.from(this.rooms.get(String(room)) || []);
  }

  roomsFor(socket) {
    return Array.from(this.socketRooms.get(socket?.id) || []);
  }

  allRooms() {
    return Array.from(this.rooms.keys());
  }

  broadcast(room, message, senderSocket = null, except = null) {
    const members = this.members(room);

    let sent = 0;
    let skipped = 0;
    let errors = 0;

    for (const socket of members) {
      if (senderSocket && socket === senderSocket) {
        skipped++;
        continue;
      }

      if (except && except.has(socket.id)) {
        skipped++;
        continue;
      }

      try {
        socket.rawSend(message);
        sent++;
      } catch {
        errors++;
      }
    }

    return { sent, skipped, errors };
  }

  snapshot() {
    const rooms = {};

    for (const [room, set] of this.rooms) {
      rooms[room] = {
        size: set.size,
        sockets: Array.from(set).map((socket) => socket.id)
      };
    }

    return {
      rooms,
      roomCount: this.rooms.size,
      socketCount: this.socketRooms.size
    };
  }
}

class ExpressWsSocket extends EventEmitter {
  constructor(conn, req, app, route) {
    super();

    this.id = randomUUID();
    this.sid = this.id;

    this.conn = conn;
    this.raw = conn;
    this.request = req;
    this.req = req;
    this.app = app;
    this.route = route;
    this.data = Object.create(null);

    this.connectedAt = now();
    this.disconnectedAt = 0;
    this.connected = true;
    this.disconnected = false;

    this.handshake = {
      time: this.connectedAt,
      path: req.ws?.path || '/',
      query: req.query || Object.create(null),
      params: req.params || Object.create(null),
      headers: req.headers || Object.create(null),
      address: remoteAddressOf(req, conn)
    };

    this._ackId = 1;
    this._acks = new Map();

    this._onMessage = (payload, isBinary) => this._handleIncoming(payload, isBinary);
    this._onClose = (code, reason) => this._handleClose(code, reason);
    this._onError = (error) => this._handleError(error);

    conn.on('message', this._onMessage);
    conn.on('close', this._onClose);
    conn.on('error', this._onError);

    this.join(this.id);
  }

  send(data, options = {}) {
    return this.conn.send(data, options);
  }

  rawSend(data, options = {}) {
    return this.conn.send(data, options);
  }

  emit(event, data, callback = null) {
    if (RESERVED_EVENTS.has(event) && event !== 'disconnect' && event !== 'error') {
      throw new Error(`Event "${event}" is reserved.`);
    }

    return this._sendEvent(event, data, callback);
  }

  systemEmit(event, data, callback = null) {
    return this._sendEvent(event, data, callback);
  }

  emitWithAck(event, data, options = {}) {
    const timeoutMs = toPositiveInt(options.timeoutMs ?? options.timeout, this.app.options.ackTimeoutMs);

    return new Promise((resolve, reject) => {
      const ok = this._sendEvent(event, data, (reply) => resolve(reply), {
        timeoutMs,
        reject
      });

      if (!ok) reject(new Error('Failed to send event.'));
    });
  }

  timeout(ms) {
    return {
      emit: (event, data, callback) => {
        return this._sendEvent(event, data, callback, {
          timeoutMs: toPositiveInt(ms, this.app.options.ackTimeoutMs)
        });
      },

      emitWithAck: (event, data, options = {}) => {
        return this.emitWithAck(event, data, {
          ...options,
          timeoutMs: toPositiveInt(ms, this.app.options.ackTimeoutMs)
        });
      }
    };
  }

  join(room) {
    const rooms = Array.isArray(room) || room instanceof Set
      ? Array.from(room)
      : [room];

    for (const item of rooms) {
      this.app.rooms.join(item, this);
    }

    return this;
  }

  leave(room) {
    const rooms = Array.isArray(room) || room instanceof Set
      ? Array.from(room)
      : [room];

    for (const item of rooms) {
      this.app.rooms.leave(item, this);
    }

    return this;
  }

  leaveAll() {
    this.app.rooms.leaveAll(this);
    return this;
  }

  get rooms() {
    return new Set(this.app.rooms.roomsFor(this));
  }

  to(room) {
    const socket = this;

    return {
      emit(event, data) {
        const msg = packet(event, data, socket.app.options.protocolOptions);
        return socket.app.rooms.broadcast(room, msg, socket);
      },

      systemEmit(event, data) {
        const msg = packet(event, data, socket.app.options.protocolOptions);
        return socket.app.rooms.broadcast(room, msg, socket);
      }
    };
  }

  in(room) {
    return this.to(room);
  }

  get broadcast() {
    const socket = this;

    return {
      emit(event, data) {
        return socket.app._broadcast(event, data, {
          except: new Set([socket.id])
        });
      },

      to(room) {
        return {
          emit(event, data) {
            const msg = packet(event, data, socket.app.options.protocolOptions);
            return socket.app.rooms.broadcast(room, msg, socket);
          }
        };
      },

      in(room) {
        return this.to(room);
      }
    };
  }

  disconnect(code = 1000, reason = 'Socket disconnected') {
    try {
      this.conn.close?.(code, reason);
    } catch {
      try {
        this.conn.terminate?.(reason);
      } catch {
        // ignore
      }
    }

    this._handleClose(code, reason);
    return this;
  }

  snapshot() {
    return {
      id: this.id,
      connected: this.connected,
      connectedAt: this.connectedAt,
      disconnectedAt: this.disconnectedAt || null,
      uptimeMs: (this.disconnectedAt || now()) - this.connectedAt,
      route: this.route?.path || null,
      routeName: this.route?.name || null,
      rooms: Array.from(this.rooms),
      pendingAcks: this._acks.size,
      handshake: this.handshake
    };
  }

  _sendEvent(event, data, callback = null, options = {}) {
    if (!this.connected) return false;

    let ackId = null;

    if (typeof callback === 'function') {
      ackId = this._ackId++;
      const timeoutMs = toPositiveInt(options.timeoutMs, this.app.options.ackTimeoutMs);

      const timer = setTimeout(() => {
        const record = this._acks.get(ackId);
        if (!record) return;

        this._acks.delete(ackId);

        const error = new Error(`ACK timeout for event "${event}"`);
        error.code = 'ACK_TIMEOUT';

        if (typeof record.reject === 'function') {
          record.reject(error);
        }
      }, timeoutMs);

      timer.unref?.();

      this._acks.set(ackId, {
        event,
        callback,
        reject: options.reject,
        timer,
        createdAt: now()
      });
    }

    let encoded;

    try {
      encoded = pack(event, data, ackId, {
        allowReservedEvents: true,
        ...(this.app.options.protocolOptions || {})
      });
    } catch {
      if (ackId !== null) this._clearAck(ackId);
      return false;
    }

    return this.rawSend(encoded);
  }

  _sendAck(ackId, reply) {
    let encoded;

    try {
      encoded = pack('__ack__', reply, ackId, {
        allowReservedEvents: true,
        ...(this.app.options.protocolOptions || {})
      });
    } catch {
      return false;
    }

    return this.rawSend(encoded);
  }

  _handleIncoming(payload, isBinary = false) {
    if (isBinary) {
      super.emit('binary', payload);
      super.emit('message', payload, true);
      return;
    }

    const raw = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
    const decoded = unpack(raw);

    if (!decoded || typeof decoded.event !== 'string') {
      super.emit('message', raw, false);
      return;
    }

    if (decoded.event === '__ack__') {
      this._handleAck(decoded.ackId, decoded.data);
      return;
    }

    const ack = decoded.ackId !== null && decoded.ackId !== undefined
      ? (reply) => this._sendAck(decoded.ackId, reply)
      : null;

    if (ack) {
      super.emit(decoded.event, decoded.data, ack);
    } else {
      super.emit(decoded.event, decoded.data);
    }

    super.emit('*', decoded.event, decoded.data, ack);
  }

  _handleAck(ackId, data) {
    const id = Number.isFinite(Number(ackId)) ? Number(ackId) : ackId;
    const record = this._acks.get(id);

    if (!record) return;

    this._acks.delete(id);
    clearTimeout(record.timer);

    try {
      record.callback(data);
    } catch (error) {
      this._handleError(error);
    }
  }

  _clearAck(ackId) {
    const record = this._acks.get(ackId);
    if (!record) return false;

    clearTimeout(record.timer);
    this._acks.delete(ackId);
    return true;
  }

  _handleClose(code = 1000, reason = '') {
    if (this.disconnected) return;

    this.connected = false;
    this.disconnected = true;
    this.disconnectedAt = now();

    for (const [ackId, record] of this._acks) {
      clearTimeout(record.timer);
      if (typeof record.reject === 'function') {
        record.reject(new Error('Socket disconnected before ACK.'));
      }
      this._acks.delete(ackId);
    }

    this.leaveAll();

    super.emit('disconnect', code, reason);
    super.emit('close', code, reason);
  }

  _handleError(error) {
    if (this.listenerCount('error') > 0) {
      super.emit('error', error);
    }

    this.app._handleError(error, {
      socketId: this.id,
      route: this.route?.path
    });
  }
}

class BroadcastOperator {
  constructor(app, rooms = new Set(), except = new Set()) {
    this.app = app;
    this.rooms = rooms;
    this.except = except;
  }

  to(room) {
    const rooms = new Set(this.rooms);
    const list = Array.isArray(room) || room instanceof Set ? Array.from(room) : [room];

    for (const value of list) {
      const name = String(value ?? '').trim();
      if (name) rooms.add(name);
    }

    return new BroadcastOperator(this.app, rooms, new Set(this.except));
  }

  in(room) {
    return this.to(room);
  }

  exceptSocket(socketOrId) {
    const except = new Set(this.except);
    const id = typeof socketOrId === 'string' ? socketOrId : socketOrId?.id;

    if (id) except.add(id);

    return new BroadcastOperator(this.app, new Set(this.rooms), except);
  }

  except(socketOrId) {
    return this.exceptSocket(socketOrId);
  }

  emit(event, data) {
    if (this.rooms.size === 0) {
      return this.app._broadcast(event, data, {
        except: this.except
      });
    }

    let total = {
      sent: 0,
      skipped: 0,
      errors: 0
    };

    const msg = packet(event, data, this.app.options.protocolOptions);

    for (const room of this.rooms) {
      const result = this.app.rooms.broadcast(room, msg, null, this.except);
      total.sent += result.sent;
      total.skipped += result.skipped;
      total.errors += result.errors;
    }

    return total;
  }
}

class RouteBuilder {
  constructor(app, path, seed = {}) {
    this.app = app;
    this.path = normalizePath(path);
    this.middlewareStack = Array.from(seed.middleware || []);
    this.constraints = { ...(seed.constraints || {}) };
    this.routeOptions = { ...(seed.options || {}) };
    this.routeMeta = { ...(seed.meta || {}) };
    this.routeName = seed.name || null;
  }

  middleware(...handlers) {
    return this.use(...handlers);
  }

  use(...handlers) {
    this.middlewareStack.push(...handlers.flat().filter(Boolean));
    return this;
  }

  where(name, pattern) {
    this.constraints[name] = pattern;
    return this;
  }

  options(options = {}) {
    Object.assign(this.routeOptions, options || {});
    return this;
  }

  meta(meta = {}) {
    Object.assign(this.routeMeta, meta || {});
    return this;
  }

  name(name) {
    this.routeName = String(name || '');
    return this;
  }

  auth(middleware) {
    if (middleware) this.middlewareStack.push(middleware);
    this.routeMeta.auth = true;
    return this;
  }

  rateLimit(options) {
    this.routeOptions.rateLimit = options;
    return this;
  }

   ws(...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(this.path, {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      constraints: this.constraints,
      options: this.routeOptions,
      meta: this.routeMeta,
      name: this.routeName
    });
  }

  get(...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(this.path, {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      constraints: this.constraints,
      options: this.routeOptions,
      meta: normalizeRouteAliasMeta('get', this.routeMeta),
      name: this.routeName
    });
  }

  on(...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(this.path, {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      constraints: this.constraints,
      options: this.routeOptions,
      meta: normalizeRouteAliasMeta('on', this.routeMeta),
      name: this.routeName
    });
  }
}

class RouteGroup {
  constructor(app, prefix = '/', middleware = [], options = {}) {
    this.app = app;
    this.prefix = normalizePath(prefix);
    this.middlewareStack = Array.from(middleware || []);
    this.groupOptions = { ...(options || {}) };
  }

  use(...handlers) {
    this.middlewareStack.push(...handlers.flat().filter(Boolean));
    return this;
  }

  middleware(...handlers) {
    return this.use(...handlers);
  }

  route(path) {
    return new RouteBuilder(this.app, joinPaths(this.prefix, path), {
      middleware: this.middlewareStack,
      options: this.groupOptions
    });
  }

  ws(path, ...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(joinPaths(this.prefix, path), {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      options: this.groupOptions
    });
  }

  get(path, ...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(joinPaths(this.prefix, path), {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      options: this.groupOptions,
      meta: normalizeRouteAliasMeta('get')
    });
  }

  on(path, ...handlers) {
    const handler = handlers.pop();

    return this.app._registerRoute(joinPaths(this.prefix, path), {
      middleware: [...this.middlewareStack, ...handlers],
      handler,
      options: this.groupOptions,
      meta: normalizeRouteAliasMeta('on')
    });
  }

  group(prefix, callback) {
    const child = new RouteGroup(this.app, joinPaths(this.prefix, prefix), this.middlewareStack, this.groupOptions);

    if (typeof callback === 'function') {
      callback(child);
    }

    return child;
  }

  namespace(prefix) {
    return this.group(prefix, null);
  }
}

export class ExpressSkin extends EventEmitter {
  constructor(httpServer = null, options = {}) {
    super();

    this.server = null;
    this.options = normalizeOptions(options);

    this.routes = new Map();
    this.namedRoutes = new Map();
    this._routeList = [];

    this.globalMiddleware = [];
    this.pathMiddleware = [];

    this.rooms = new ExpressRoomRegistry();

    this._servers = new Map();
    this._connections = new Set();
    this._ipCounts = new Map();
    this._routeCounts = new Map();

    this._closed = false;
    this._createdAt = now();

    this._globalRateLimit = new FixedWindowRateLimiter(this.options.rateLimit || false);
    this._routeRateLimiters = new Map();

    this.stats = {
      upgrades: 0,
      accepted: 0,
      rejected: 0,
      routeMisses: 0,
      middlewareErrors: 0,
      connections: 0,
      disconnects: 0,
      broadcasts: 0,
      errors: 0
    };

      if (httpServer) this.attach(httpServer);
  }

  /**
   * Dual-purpose API:
   *
   * EventEmitter mode:
   *   app.on('connection', fn)
   *   app.on('error', fn)
   *
   * WebSocket route alias mode:
   *   app.on('/chat', handler)
   *   app.on('/rooms/:room', auth, handler)
   *
   * This preserves EventEmitter compatibility while adding the requested
   * Express/Socket.IO-style route ergonomics.
   */
  on(eventOrPath, ...handlers) {
    if (isRoutePathLike(eventOrPath)) {
      return this._registerRouteAlias('on', eventOrPath, handlers);
    }

    super.on(eventOrPath, ...handlers);
    return this;
  }

  /**
   * Express-style WebSocket route alias.
   *
   * WebSocket upgrades are HTTP GET requests, so this is a natural alias for:
   *   app.ws('/path', ...handlers)
   */
  get(path, ...handlers) {
    return this._registerRouteAlias('get', path, handlers);
  }

  /**
   * Optional explicit aliases for teams that prefer HTTP-ish naming.
   */
  routeGet(path, ...handlers) {
    return this.get(path, ...handlers);
  }

  _registerRouteAlias(alias, path, handlers = []) {
    const stack = Array.from(handlers || []);
    const handler = stack.pop();

    return this._registerRoute(path, {
      middleware: stack,
      handler,
      meta: normalizeRouteAliasMeta(alias)
    });
  }

  attach(server) {
    if (!server || typeof server.on !== 'function') {
      throw new Error('[ExpressSkin] attach(server) requires an HTTP server/EventEmitter.');
    }

    if (this._servers.has(server)) return this;

    const listener = (req, socket, head) => this._handleUpgrade(req, socket, head);

    server.on('upgrade', listener);
    this._servers.set(server, listener);
    this.server = server;

    this.emit('attach', { server, at: now() });

    return this;
  }

  detach(server = null) {
    const targets = server ? [server] : Array.from(this._servers.keys());

    for (const srv of targets) {
      const listener = this._servers.get(srv);
      if (!listener) continue;

      try {
        srv.off?.('upgrade', listener);
        srv.removeListener?.('upgrade', listener);
      } catch {
        // ignore
      }

      this._servers.delete(srv);
    }

    if (!server || this.server === server) {
      this.server = this._servers.keys().next().value || null;
    }

    this.emit('detach', { server, all: !server, at: now() });

    return this;
  }

  use(pathOrFn, ...handlers) {
    if (typeof pathOrFn === 'string') {
      const path = normalizePath(pathOrFn);

      for (const fn of handlers.flat()) {
        if (typeof fn === 'function') {
          this.pathMiddleware.push({ path, fn });
        }
      }

      return this;
    }

    if (typeof pathOrFn === 'function') {
      this.globalMiddleware.push(pathOrFn);
    }

    for (const fn of handlers.flat()) {
      if (typeof fn === 'function') {
        this.globalMiddleware.push(fn);
      }
    }

    return this;
  }

  ws(path, ...handlers) {
    const handler = handlers.pop();

    return this._registerRoute(path, {
      middleware: handlers,
      handler
    });
  }

  route(path) {
    return new RouteBuilder(this, path);
  }

  group(prefix, ...args) {
    const callback = typeof args[args.length - 1] === 'function' ? args.pop() : null;
    const group = new RouteGroup(this, prefix, args.flat().filter(Boolean));

    if (callback) callback(group);

    return group;
  }

  namespace(prefix) {
    return this.group(prefix);
  }

  to(room) {
    return new BroadcastOperator(this).to(room);
  }

  in(room) {
    return this.to(room);
  }

  except(socketOrId) {
    return new BroadcastOperator(this).except(socketOrId);
  }

  broadcast(event, data) {
    return this._broadcast(event, data);
  }

  routesList() {
    return this._routeList.map((route) => ({
      id: route.id,
      name: route.name,
      path: route.path,
      middleware: route.middleware.length,
      meta: { ...route.meta },
      options: { ...route.options },
      createdAt: route.createdAt
    }));
  }

  url(name, params = {}) {
    const route = this.namedRoutes.get(String(name));

    if (!route) return null;

    let path = route.path;

    for (const [key, value] of Object.entries(params || {})) {
      path = path.replace(`:${key}`, encodeURIComponent(String(value)));
      path = path.replace(`:${key}?`, encodeURIComponent(String(value)));
    }

    return path;
  }

  snapshot() {
    return {
      type: 'ExpressSkin',
      version: EXPRESS_SKIN_VERSION,
      uptimeMs: now() - this._createdAt,
      closed: this._closed,
      attachedServers: this._servers.size,
      routes: this.routesList(),
      connections: this._connections.size,
      rooms: this.rooms.snapshot(),
      stats: { ...this.stats },
      rateLimit: {
        global: this._globalRateLimit.snapshot(),
        routes: this._routeRateLimiters.size
      }
    };
  }

  metrics() {
    return {
      routes: this._routeList.length,
      connections: this._connections.size,
      rooms: this.rooms.allRooms().length,
      ...this.stats
    };
  }

  health() {
    return {
      ok: !this._closed,
      closed: this._closed,
      attachedServers: this._servers.size,
      connections: this._connections.size,
      routes: this._routeList.length,
      at: now()
    };
  }

  async close(code = 1001, reason = 'ExpressSkin closing') {
    if (this._closed) return this;

    this._closed = true;
    this.detach();

    for (const socket of Array.from(this._connections)) {
      try {
        socket.disconnect(code, reason);
      } catch {
        // ignore
      }
    }

    this._connections.clear();
    this._ipCounts.clear();
    this._routeCounts.clear();

    this.emit('close', { code, reason, at: now() });

    return this;
  }

  _registerRoute(path, config) {
    const routePath = normalizePath(path);
    const constraints = config.constraints || Object.create(null);
    const compiled = compileRoute(routePath, constraints);

    const route = {
      id: randomUUID(),
      name: config.name || null,
      path: routePath,
      regex: compiled.regex,
      keys: compiled.keys,
      score: compiled.score,
      middleware: Array.from(config.middleware || []).filter(Boolean),
      handler: config.handler,
      constraints,
      options: mergeRouteOptions(this.options, config.options || {}),
      meta: { ...(config.meta || {}) },
      createdAt: now()
    };

    if (typeof route.handler !== 'function') {
      throw new TypeError(`[ExpressSkin] ws("${routePath}") requires a connection handler.`);
    }

    this.routes.set(routePath, route);
    this._routeList.push(route);

    this._routeList.sort((a, b) => b.score - a.score || a.createdAt - b.createdAt);

    if (route.name) {
      this.namedRoutes.set(route.name, route);
    }

    this.emit('route', {
      route: this._publicRoute(route),
      at: now()
    });

    return route;
  }

  async _handleUpgrade(req, socket, head) {
    this.stats.upgrades++;

    if (this._closed) {
      this.stats.rejected++;
      abortRawSocket(socket, 503, 'Service Unavailable');
      return;
    }

    const parsed = safeParseUrl(req?.url || '/');
    const routeMatch = this._matchRoute(parsed.pathname);

    if (!routeMatch) {
      this.stats.routeMisses++;
      this.stats.rejected++;
      abortRawSocket(socket, this.options.closeNotFoundStatus, this.options.closeNotFoundReason);
      return;
    }

    const { route, params } = routeMatch;
    const ip = remoteAddressOf(req, socket);

    if (!this._checkCapacity(route, ip)) {
      this.stats.rejected++;
      abortRawSocket(socket, this.options.closeOverloadedStatus, this.options.closeOverloadedReason);
      return;
    }

    if (!this._checkRateLimits(route, ip)) {
      this.stats.rejected++;
      abortRawSocket(socket, 429, 'Too Many Requests');
      return;
    }

    req.params = params;
    req.query = parsed.query;
    req.ws = {
      path: parsed.pathname,
      route: this._publicRoute(route),
      params,
      query: parsed.query,
      ip
    };

    const stack = [
      ...this.globalMiddleware,
      ...this._pathMiddlewareFor(parsed.pathname),
      ...route.middleware
    ];

    const ctx = {
      app: this,
      req,
      socket,
      head,
      route,
      params,
      query: parsed.query,
      ip
    };

    try {
      await this._runMiddleware(stack, ctx);

      const extensions = handleUpgrade(req, socket, head, route.options);
      if (extensions === null) {
        this.stats.rejected++;
        return;
      }

      const conn = new WebSocketConnection(socket, head, extensions, {
        ...route.options,
        compression: route.options.compression || route.options.perMessageDeflate || null
      });

      const ws = new ExpressWsSocket(conn, req, this, route);

      this._trackSocket(ws, route, ip);

      this.stats.accepted++;
      this.stats.connections++;

      this.emit('connection', ws, req);
      this.emit('connect', ws, req);

      const result = route.handler(ws, req);

      if (isPromiseLike(result)) {
        result.catch((error) => {
          this._handleError(error, {
            phase: 'route-handler',
            route: route.path,
            socketId: ws.id
          });

          ws.disconnect(1011, 'Handler Error');
        });
      }
    } catch (error) {
      this.stats.middlewareErrors++;
      this.stats.rejected++;

      this._handleError(error, {
        phase: 'upgrade',
        route: route.path,
        ip
      });

      if (socket && socket.destroyed !== true) {
        const code = error.statusCode || error.status || this.options.closeUnauthorizedCode || 401;
        const message = error.message || this.options.closeUnauthorizedReason || 'Unauthorized';
        abortRawSocket(socket, code, message);
      }
    }
  }

  _matchRoute(pathnameOrUrl) {
    const path = normalizePath(String(pathnameOrUrl || '/').split('?')[0]);

    const exact = this.routes.get(path);
    if (exact) {
      return {
        route: exact,
        params: Object.create(null)
      };
    }

    for (const route of this._routeList) {
      const params = matchRoute(route, path);
      if (params) {
        return { route, params };
      }
    }

    return null;
  }

  _pathMiddlewareFor(pathname) {
    const out = [];

    for (const item of this.pathMiddleware) {
      if (
        item.path === '/' ||
        pathname === item.path ||
        pathname.startsWith(`${item.path}/`)
      ) {
        out.push(item.fn);
      }
    }

    return out;
  }

  _runMiddleware(stack, ctx) {
    return new Promise((resolve, reject) => {
      let index = 0;

      const run = () => {
        if (index >= stack.length) {
          resolve();
          return;
        }

        const middleware = stack[index++];

        let timer = null;
        let settled = false;

        const done = (error) => {
          if (settled) return;
          settled = true;

          if (timer) clearTimeout(timer);

          if (error) reject(error);
          else run();
        };

        if (this.options.middlewareTimeoutMs > 0) {
          timer = setTimeout(() => {
            const error = makeError(
              `Middleware timed out after ${this.options.middlewareTimeoutMs}ms.`,
              'MIDDLEWARE_TIMEOUT'
            );

            done(error);
          }, this.options.middlewareTimeoutMs);

          timer.unref?.();
        }

        try {
          let result;

          if (middleware.length >= 4) {
            result = middleware(ctx.req, ctx.socket, ctx.head, done);
          } else if (middleware.length === 3) {
            result = middleware(ctx.req, ctx.socket, done);
          } else if (middleware.length === 2) {
            result = middleware(ctx, done);
          } else {
            result = middleware(ctx);
          }

          if (isPromiseLike(result)) {
            result.then((value) => {
              if (value === false) {
                done(makeError('Middleware rejected connection.', 'MIDDLEWARE_REJECTED'));
              } else {
                done();
              }
            }).catch(done);
          } else if (middleware.length < 2) {
            if (result === false) {
              done(makeError('Middleware rejected connection.', 'MIDDLEWARE_REJECTED'));
            } else {
              done();
            }
          }
        } catch (error) {
          done(error);
        }
      };

      run();
    });
  }

  _checkCapacity(route, ip) {
    if (this.options.maxConnections > 0 && this._connections.size >= this.options.maxConnections) {
      return false;
    }

    if (this.options.maxConnectionsPerIp > 0) {
      const count = this._ipCounts.get(ip) || 0;
      if (count >= this.options.maxConnectionsPerIp) return false;
    }

    const maxPerRoute = toNonNegativeInt(
      route.options.maxConnectionsPerRoute ?? this.options.maxConnectionsPerRoute,
      0
    );

    if (maxPerRoute > 0) {
      const count = this._routeCounts.get(route.id) || 0;
      if (count >= maxPerRoute) return false;
    }

    return true;
  }

  _checkRateLimits(route, ip) {
    if (!this._globalRateLimit.take(ip)) return false;

    const config = route.options.rateLimit;

    if (!config) return true;

    let limiter = this._routeRateLimiters.get(route.id);

    if (!limiter) {
      limiter = new FixedWindowRateLimiter(config);
      this._routeRateLimiters.set(route.id, limiter);
    }

    return limiter.take(ip);
  }

  _trackSocket(socket, route, ip) {
    this._connections.add(socket);
    this._ipCounts.set(ip, (this._ipCounts.get(ip) || 0) + 1);
    this._routeCounts.set(route.id, (this._routeCounts.get(route.id) || 0) + 1);

    socket.once('disconnect', (code, reason) => {
      this._connections.delete(socket);

      const ipCount = (this._ipCounts.get(ip) || 1) - 1;
      if (ipCount <= 0) this._ipCounts.delete(ip);
      else this._ipCounts.set(ip, ipCount);

      const routeCount = (this._routeCounts.get(route.id) || 1) - 1;
      if (routeCount <= 0) this._routeCounts.delete(route.id);
      else this._routeCounts.set(route.id, routeCount);

      this.stats.disconnects++;

      this.emit('disconnect', socket, code, reason);
    });
  }

  _broadcast(event, data, options = {}) {
    const except = options.except || new Set();
    const msg = packet(event, data, this.options.protocolOptions);

    let sent = 0;
    let skipped = 0;
    let errors = 0;

    for (const socket of this._connections) {
      if (except.has(socket.id)) {
        skipped++;
        continue;
      }

      try {
        socket.rawSend(msg);
        sent++;
      } catch {
        errors++;
      }
    }

    this.stats.broadcasts++;

    return { sent, skipped, errors };
  }

  _publicRoute(route) {
    return {
      id: route.id,
      name: route.name,
      path: route.path,
      keys: route.keys.slice(),
      meta: { ...route.meta },
      options: { ...route.options },
      createdAt: route.createdAt
    };
  }

  _handleError(error, meta = null) {
    this.stats.errors++;

    try {
      this.options.onError?.(error, meta, this);
    } catch {
      // ignore
    }

    try {
      this.options.hooks?.error?.(error, meta, this);
    } catch {
      // ignore
    }

    try {
      if (this.options.debug && this.options.logger) {
        this.options.logger.error?.('[ExpressSkin]', error, meta);
      }
    } catch {
      // ignore
    }

    if (this.listenerCount('error') > 0) {
      try {
        this.emit('error', error, meta);
      } catch {
        // ignore
      }
    }
  }
}

export default ExpressSkin;
