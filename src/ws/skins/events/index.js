'use strict';

// src/ws/skins/events/index.js

import { EventEmitter } from 'node:events';

import { RealtimeIO } from '../../engine/RealtimeIO.js';
import { WebRTCSignalingHub } from '../../signaling/webrtc.js';
import { StunServer } from '../../ice/stun.js';
import { pack } from './protocol.js';

/**
 * RawNode SocketIOSkin
 * ---------------------------------------------------------------------------
 * Production-grade Socket.IO-style compatibility facade over RawNode RealtimeIO.
 *
 * Compatibility preserved:
 * - new SocketIOSkin(httpServer?, options?)
 * - io.on('connection', fn)
 * - io.attach(server)
 * - io.plug(coreConn, req?)
 * - io.of(name)
 * - io.use(fn)
 * - io.to(room).emit(event, data)
 * - io.attachStun(udp)
 *
 * Additive upgrades:
 * - io.emit(event, data) broadcasts through the root namespace
 * - io.broadcast(event, data)
 * - io.in(room)
 * - io.except(socketOrId)
 * - io.namespace('/admin').middleware(auth).room('dashboard').emit(...)
 * - io.plugin(plugin), io.usePlugin(plugin), io.adapter(plugin)
 * - io.detach(server?)
 * - io.close()
 * - io.health()
 * - io.snapshot()
 * - io.metrics()
 * - io.compat()
 * - io.migrationGuide()
 * - STUN/signaling lifecycle forwarding
 * - socket.broadcast.emit(...) compatibility decoration
 */

export const SOCKET_IO_SKIN_VERSION = '2.0.0';

export const SOCKET_IO_COMPATIBILITY = Object.freeze({
  api: 'compatible-with-common-socket-io-server-patterns',
  behavior: 'compatible-where-rawnode-event-protocol-allows',
  wireProtocol: 'rawnode-native-not-socket-io-wire-protocol',
  dependencies: 'zero-third-party-dependencies'
});

const LOCAL_EVENTS = new Set([
  'newListener',
  'removeListener',
  'connection',
  'connect',
  'disconnect',
  'close',
  'error',
  'ready',
  'attach',
  'detach',
  'upgrade:rejected',
  'stun:attach',
  'stun:detach',
  'stun:close',
  'signaling:close',
  'plugin',
  'adapter',
  'health',
  '*'
]);

function now() {
  return Date.now();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeNamespace(name) {
  let value = String(name || '/').trim();

  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;
  if (value.length > 1 && value.endsWith('/')) value = value.slice(0, -1);

  return value;
}

function normalizeRooms(room) {
  if (room == null) return [];

  const list = Array.isArray(room) || room instanceof Set
    ? Array.from(room)
    : [room];

  return list
    .map((value) => String(value ?? '').trim())
    .filter(Boolean);
}

function socketId(socketOrId) {
  if (!socketOrId) return null;
  if (typeof socketOrId === 'string') return socketOrId;
  return socketOrId.id ?? socketOrId.sid ?? null;
}

function normalizeSocketIds(input) {
  if (input == null) return [];

  const list = Array.isArray(input) || input instanceof Set
    ? Array.from(input)
    : [input];

  return list
    .map((item) => socketId(item))
    .filter(Boolean);
}

function safeCall(fn, ...args) {
  try {
    return fn(...args);
  } catch {
    return undefined;
  }
}

function maybePromise(value, onError) {
  if (value && typeof value.then === 'function') {
    value.catch((error) => {
      if (typeof onError === 'function') onError(error);
    });
  }

  return value;
}

function normalizeOptions(options = {}) {
  const raw = isPlainObject(options) ? options : {};

  const stun = isPlainObject(raw.stun)
    ? raw.stun
    : { enabled: false };

  const webrtc = isPlainObject(raw.webrtc)
    ? raw.webrtc
    : { enabled: true, topology: 'mesh' };

  return {
    // Handshake / upgrade policy
    allowedOrigins: raw.allowedOrigins || null,
    compress: raw.compress || false,

    // RealtimeIO options
    path: raw.path || raw.basePath || '/',
    basePath: raw.basePath || raw.path || '/',
    dynamicNamespaces: raw.dynamicNamespaces !== false,
    namespaceQueryKey: raw.namespaceQueryKey || raw.nspQueryKey || 'nsp',
    allowNamespaceFromPath: raw.allowNamespaceFromPath !== false,

    // WebRTC signaling
    webrtc,

    // STUN helper
    stun,

    // Socket.IO-style compatibility behavior
    compatibility: {
      decorateSockets: true,
      emitBroadcastsByDefault: true,
      localEvents: Array.from(LOCAL_EVENTS),
      ...(isPlainObject(raw.compatibility) ? raw.compatibility : {})
    },

    // Observability
    observable: raw.observable !== false,
    debug: raw.debug === true,
    logger: raw.logger || null,
    metrics: raw.metrics || null,
    hooks: isPlainObject(raw.hooks) ? raw.hooks : null,

    ...raw
  };
}

function makePacket(event, data, protocolOptions = {}) {
  try {
    return pack(event, data, null, {
      allowReservedEvents: true,
      ...(protocolOptions || {})
    });
  } catch {
    return JSON.stringify([event, data]);
  }
}

class SkinBroadcastOperator {
  constructor(skin, namespace = '/', rooms = new Set(), except = new Set(), flags = {}) {
    this.skin = skin;
    this.namespaceName = normalizeNamespace(namespace);
    this.rooms = rooms;
    this.exceptIds = except;
    this.flags = flags;
  }

  to(room) {
    const next = new Set(this.rooms);

    for (const value of normalizeRooms(room)) {
      next.add(value);
    }

    return new SkinBroadcastOperator(
      this.skin,
      this.namespaceName,
      next,
      new Set(this.exceptIds),
      { ...this.flags }
    );
  }

  in(room) {
    return this.to(room);
  }

  except(socketOrId) {
    const next = new Set(this.exceptIds);

    for (const id of normalizeSocketIds(socketOrId)) {
      next.add(id);
    }

    return new SkinBroadcastOperator(
      this.skin,
      this.namespaceName,
      new Set(this.rooms),
      next,
      { ...this.flags }
    );
  }

  compress(enabled = true) {
    return new SkinBroadcastOperator(
      this.skin,
      this.namespaceName,
      new Set(this.rooms),
      new Set(this.exceptIds),
      { ...this.flags, compress: enabled !== false }
    );
  }

  get volatile() {
    return new SkinBroadcastOperator(
      this.skin,
      this.namespaceName,
      new Set(this.rooms),
      new Set(this.exceptIds),
      { ...this.flags, volatile: true }
    );
  }

  timeout(ms) {
    return new SkinBroadcastOperator(
      this.skin,
      this.namespaceName,
      new Set(this.rooms),
      new Set(this.exceptIds),
      { ...this.flags, timeoutMs: Number(ms) || 0 }
    );
  }

  emit(event, data) {
    return this.skin._broadcast(this.namespaceName, event, data, {
      rooms: this.rooms,
      exceptIds: this.exceptIds,
      flags: this.flags,
      allowReserved: false
    });
  }

  systemEmit(event, data) {
    return this.skin._broadcast(this.namespaceName, event, data, {
      rooms: this.rooms,
      exceptIds: this.exceptIds,
      flags: this.flags,
      allowReserved: true
    });
  }

  async emitWithAck(event, data, options = {}) {
    return this.skin._broadcastWithAck(this.namespaceName, event, data, {
      rooms: this.rooms,
      exceptIds: this.exceptIds,
      flags: {
        ...this.flags,
        ...(options || {})
      }
    });
  }
}

class RawNodeNamespaceFluent {
  constructor(skin, namespaceName) {
    this.skin = skin;
    this.namespaceName = normalizeNamespace(namespaceName);
    this.nsp = skin.of(this.namespaceName);
    this._rooms = new Set();
    this._except = new Set();
  }

  middleware(fn) {
    if (typeof this.nsp.use === 'function') this.nsp.use(fn);
    return this;
  }

  use(fn) {
    return this.middleware(fn);
  }

  on(event, fn) {
    this.nsp.on?.(event, fn);
    return this;
  }

  once(event, fn) {
    this.nsp.once?.(event, fn);
    return this;
  }

  off(event, fn) {
    this.nsp.off?.(event, fn);
    return this;
  }

  room(room) {
    for (const value of normalizeRooms(room)) {
      this._rooms.add(value);
    }

    return this;
  }

  to(room) {
    return this.room(room);
  }

  in(room) {
    return this.room(room);
  }

  except(socketOrId) {
    for (const id of normalizeSocketIds(socketOrId)) {
      this._except.add(id);
    }

    return this;
  }

  emit(event, data) {
    return this.skin._broadcast(this.namespaceName, event, data, {
      rooms: this._rooms,
      exceptIds: this._except,
      allowReserved: false
    });
  }

  systemEmit(event, data) {
    return this.skin._broadcast(this.namespaceName, event, data, {
      rooms: this._rooms,
      exceptIds: this._except,
      allowReserved: true
    });
  }

  snapshot() {
    return typeof this.nsp.snapshot === 'function'
      ? this.nsp.snapshot()
      : {
          name: this.namespaceName,
          sockets: this.nsp.sockets?.size || 0,
          rooms: typeof this.nsp.rooms?.allRooms === 'function'
            ? this.nsp.rooms.allRooms()
            : []
        };
  }
}

export class SocketIOSkin extends EventEmitter {
  constructor(httpServer = null, options = {}) {
    super();

    this.createdAt = now();
    this.options = normalizeOptions(options);

    this._attachedServers = new Set();
    this._upgradeRegistrations = new Map();
    this._closed = false;
    this._draining = false;
    this._anyListeners = new Set();

    this.stats = {
      connections: 0,
      disconnections: 0,
      broadcasts: 0,
      broadcastRecipients: 0,
      broadcastErrors: 0,
      attachments: 0,
      detaches: 0,
      errors: 0,
      closeCalls: 0
    };

    this.setMaxListeners(
      Number.isFinite(this.options.maxListeners)
        ? this.options.maxListeners
        : 0
    );

    // Core engine
    this.io = new RealtimeIO(this.options);

    // WebRTC signaling hub
    this.signaling = new WebRTCSignalingHub(this.options.webrtc || {});

    if (this.options.webrtc?.enabled !== false) {
      this.io.usePlugin?.(this.signaling);
    }

    // Optional STUN server helper
    this.stun = new StunServer(this.options.stun || {});

    this._wireEngineEvents();

    if (httpServer) this.attach(httpServer);
  }

  // ---------------------------------------------------------------------------
  // EventEmitter compatibility + Socket.IO-style broadcast emit
  // ---------------------------------------------------------------------------

  emit(event, data, options = {}) {
    if (this._isLocalEvent(event)) {
      return this._emitLocal(event, data, options);
    }

    return this.broadcast(event, data, options);
  }

  emitLocal(event, ...args) {
    return this._emitLocal(event, ...args);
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

  _isLocalEvent(event) {
    if (LOCAL_EVENTS.has(event)) return true;

    const configured = this.options.compatibility?.localEvents;
    if (Array.isArray(configured) && configured.includes(event)) return true;

    return false;
  }

  _emitLocal(event, ...args) {
    try {
      super.emit(event, ...args);
    } catch (error) {
      this._handleError(error, { phase: 'emitLocal', event });
    }

    for (const fn of Array.from(this._anyListeners)) {
      try {
        fn(event, ...args);
      } catch (error) {
        this._handleError(error, { phase: 'onAny', event });
      }
    }

    return true;
  }

  // ---------------------------------------------------------------------------
  // Engine lifecycle
  // ---------------------------------------------------------------------------

  attach(httpServer, options = {}) {
    if (!httpServer) return this;

    this.io.attach?.(httpServer, options);
    this._attachedServers.add(httpServer);
    this.stats.attachments++;

    this._emitLocal('attach', {
      server: httpServer,
      at: now()
    });

    return this;
  }

  attachUpgradeRegistry(httpServer, options = {}) {
    if (!httpServer || typeof httpServer.registerUpgrade !== 'function') {
      throw new TypeError('SocketIOSkin.attachUpgradeRegistry() requires a RawNode HTTP upgrade registry.');
    }
    if (this._upgradeRegistrations.has(httpServer)) return this;
    const timeoutMs = Math.max(1, Number(options.timeoutMs || this.options.handshakeTimeoutMs || 15_000));
    const detach = httpServer.registerUpgrade(
      options.path || '*',
      (req, socket, head) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled || socket.destroyed) return;
          settled = true;
          socket.destroy(Object.assign(new Error('WebSocket upgrade deadline exceeded'), { code: 'WS_UPGRADE_TIMEOUT' }));
        }, timeoutMs);
        timer.unref?.();
        try {
          const consumed = this.handleUpgrade(req, socket, head);
          settled = true;
          clearTimeout(timer);
          if (!consumed && !socket.destroyed) socket.destroy();
          return consumed;
        } catch (error) {
          settled = true;
          clearTimeout(timer);
          socket.destroy(error);
          throw error;
        }
      },
      {
        priority: Number(options.priority) || 100,
        predicate: (req, socket, head) => {
          if (typeof options.predicate === 'function' && !options.predicate(req, socket, head)) return false;
          return this.matchesUpgrade(req);
        }
      }
    );
    this._upgradeRegistrations.set(httpServer, detach);
    this.stats.attachments++;
    this._emitLocal('attach', { server: httpServer, registry: true, at: now() });
    return this;
  }

  detachUpgradeRegistry(httpServer = null) {
    if (httpServer) {
      const detach = this._upgradeRegistrations.get(httpServer);
      if (!detach) return false;
      this._upgradeRegistrations.delete(httpServer);
      try { detach(); } catch {}
      this.stats.detaches++;
      this._emitLocal('detach', { server: httpServer, registry: true, at: now() });
      return true;
    }
    for (const [server, detach] of this._upgradeRegistrations) {
      try { detach(); } catch {}
      this.stats.detaches++;
      this._emitLocal('detach', { server, registry: true, at: now() });
    }
    this._upgradeRegistrations.clear();
    return this;
  }

  matchesUpgrade(req) { return this.io.matchesUpgrade?.(req) === true; }
  handleUpgrade(req, socket, head) { return this.io.handleUpgrade?.(req, socket, head) === true; }
  beginDrain(options = {}) { this._draining = true; this.io.beginDrain?.(options); return this; }
  waitForIdle(timeoutMs = 0) { return this.io.waitForIdle?.(timeoutMs) || Promise.resolve(this); }

  detach(httpServer = null) {
    if (httpServer) {
      if (typeof this.io.detach === 'function') {
        this.io.detach(httpServer);
      }

      this._attachedServers.delete(httpServer);
      this.stats.detaches++;

      this._emitLocal('detach', {
        server: httpServer,
        at: now()
      });

      return this;
    }

    for (const server of Array.from(this._attachedServers)) {
      if (typeof this.io.detach === 'function') {
        this.io.detach(server);
      }

      this.stats.detaches++;
    }

    this._attachedServers.clear();

    this._emitLocal('detach', {
      server: null,
      all: true,
      at: now()
    });

    return this;
  }

  plug(coreConn, req = null) {
    const socket = this.io.plug?.(coreConn, req);

    if (socket) {
      this._decorateSocket(socket);
    }

    return socket || null;
  }

  async close(options = {}) {
    if (this._closed) return this;

    this._closed = true;
    this._draining = true;
    this.stats.closeCalls++;

    this.detachUpgradeRegistry();
    this.detach();

    await Promise.resolve(maybePromise(this.io.close?.(options), (error) => {
      this._handleError(error, { phase: 'io.close' });
    }));

    try {
      this.stun?.close?.();
      this._emitLocal('stun:close', { at: now() });
    } catch (error) {
      this._handleError(error, { phase: 'stun.close' });
    }

    try {
      this.signaling?.close?.();
      this._emitLocal('signaling:close', { at: now() });
    } catch (error) {
      this._handleError(error, { phase: 'signaling.close' });
    }

    this._emitLocal('close', {
      at: now(),
      uptimeMs: now() - this.createdAt
    });

    return this;
  }

  // ---------------------------------------------------------------------------
  // Namespaces / middleware / plugins
  // ---------------------------------------------------------------------------

  of(name) {
    const nsp = this.io.of(normalizeNamespace(name));
    return this._decorateNamespace(nsp);
  }

  namespace(name) {
    return new RawNodeNamespaceFluent(this, name);
  }

  nsp(name) {
    return this.of(name);
  }

  use(fn) {
    this.io.use(fn);
    return this;
  }

  middleware(fn) {
    return this.use(fn);
  }

  usePlugin(plugin) {
    this.io.usePlugin?.(plugin);
    this._emitLocal('plugin', { plugin, at: now() });
    return this;
  }

  plugin(plugin) {
    return this.usePlugin(plugin);
  }

  adapter(pluginOrFactory) {
    if (!pluginOrFactory) return this;

    if (typeof pluginOrFactory === 'function') {
      const plugin = pluginOrFactory(this);
      if (plugin) this.usePlugin(plugin);
    } else {
      this.usePlugin(pluginOrFactory);
    }

    this._emitLocal('adapter', {
      adapter: pluginOrFactory,
      at: now()
    });

    return this;
  }

  reserveEvents(events, options = {}) {
    this.io.reserveEvents?.(events, options);
    return this;
  }

  // ---------------------------------------------------------------------------
  // Broadcast API
  // ---------------------------------------------------------------------------

  broadcast(event, data, options = {}) {
    return this._broadcast('/', event, data, {
      rooms: new Set(),
      exceptIds: new Set(),
      flags: options,
      allowReserved: options.allowReserved === true
    });
  }

  to(room) {
    return new SkinBroadcastOperator(this).to(room);
  }

  in(room) {
    return this.to(room);
  }

  except(socketOrId) {
    return new SkinBroadcastOperator(this).except(socketOrId);
  }

  timeout(ms) {
    return new SkinBroadcastOperator(
      this,
      '/',
      new Set(),
      new Set(),
      { timeoutMs: Number(ms) || 0 }
    );
  }

  compress(enabled = true) {
    return new SkinBroadcastOperator(
      this,
      '/',
      new Set(),
      new Set(),
      { compress: enabled !== false }
    );
  }

  get volatile() {
    return new SkinBroadcastOperator(
      this,
      '/',
      new Set(),
      new Set(),
      { volatile: true }
    );
  }

  _broadcast(namespaceName, event, data, options = {}) {
    const nsp = this.of(namespaceName);
    const rooms = options.rooms || new Set();
    const exceptIds = options.exceptIds || new Set();

    if (!options.allowReserved && this.io._reservedOutbound?.has?.(event)) {
      throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
    }

    let result = true;

    try {
      if (rooms.size === 0 && exceptIds.size === 0 && typeof nsp.emit === 'function') {
        result = nsp.emit(event, data, options.flags || {});
      } else if (rooms.size > 0 && exceptIds.size === 0) {
        for (const room of rooms) {
          if (typeof nsp.to === 'function') {
            nsp.to(room).emit(event, data, options.flags || {});
          } else {
            this._manualBroadcast(nsp, event, data, {
              rooms: new Set([room]),
              exceptIds
            });
          }
        }
      } else {
        result = this._manualBroadcast(nsp, event, data, {
          rooms,
          exceptIds
        });
      }

      this.stats.broadcasts++;
      return result;
    } catch (error) {
      this.stats.broadcastErrors++;
      this._handleError(error, {
        phase: 'broadcast',
        namespace: namespaceName,
        event
      });
      return false;
    }
  }

  async _broadcastWithAck(namespaceName, event, data, options = {}) {
    const nsp = this.of(namespaceName);
    const rooms = options.rooms || new Set();
    const exceptIds = options.exceptIds || new Set();

    const targets = this._selectSockets(nsp, rooms, exceptIds);
    const timeoutMs = Number(options.flags?.timeoutMs || options.timeoutMs || 0);

    const tasks = [];

    for (const socket of targets) {
      if (typeof socket.emitWithAck === 'function') {
        tasks.push(socket.emitWithAck(event, data, { timeoutMs }));
      } else {
        tasks.push(new Promise((resolve) => {
          socket.emit(event, data, (reply) => resolve(reply));
        }));
      }
    }

    return Promise.all(tasks);
  }

  _manualBroadcast(nsp, event, data, { rooms = new Set(), exceptIds = new Set() } = {}) {
    const packet = makePacket(event, data, this.options.protocolOptions);
    const targets = this._selectSockets(nsp, rooms, exceptIds);

    let sent = 0;
    let errors = 0;

    for (const socket of targets) {
      try {
        socket.rawSend(packet);
        sent++;
      } catch (error) {
        errors++;
        this._handleError(error, {
          phase: 'manualBroadcast',
          namespace: nsp.name,
          event,
          socketId: socket.id
        });
      }
    }

    this.stats.broadcastRecipients += sent;

    return {
      ok: errors === 0,
      sent,
      errors,
      namespace: nsp.name,
      event
    };
  }

  _selectSockets(nsp, rooms = new Set(), exceptIds = new Set()) {
    const targets = new Set();

    if (rooms && rooms.size > 0 && nsp.rooms && typeof nsp.rooms.members === 'function') {
      for (const room of rooms) {
        for (const socket of nsp.rooms.members(room)) {
          targets.add(socket);
        }
      }
    } else if (nsp.sockets && typeof nsp.sockets.values === 'function') {
      for (const socket of nsp.sockets.values()) {
        targets.add(socket);
      }
    }

    for (const socket of Array.from(targets)) {
      if (exceptIds.has(socket.id) || exceptIds.has(socket.sid)) {
        targets.delete(socket);
      }
    }

    return targets;
  }

  // ---------------------------------------------------------------------------
  // STUN / WebRTC helpers
  // ---------------------------------------------------------------------------

  attachStun(udpServerOrSocket) {
    if (this.options.stun && this.options.stun.enabled) {
      this.stun.attach(udpServerOrSocket);

      this._emitLocal('stun:attach', {
        snapshot: this.stunSnapshot(),
        at: now()
      });
    }

    return this;
  }

  detachStun(udpServerOrSocket = null) {
    this.stun?.detach?.(udpServerOrSocket);

    this._emitLocal('stun:detach', {
      snapshot: this.stunSnapshot(),
      at: now()
    });

    return this;
  }

  stunSnapshot() {
    return this.stun?.snapshot?.() || null;
  }

  stunMetrics() {
    return this.stun?.metrics?.() || '';
  }

  signalingSnapshot() {
    return this.signaling?.snapshot?.() || this.signaling?.metrics?.() || null;
  }

  // ---------------------------------------------------------------------------
  // Introspection / health
  // ---------------------------------------------------------------------------

  snapshot(options = {}) {
    const engineSnapshot = this.io?.snapshot?.(options) || null;

    return {
      type: 'SocketIOSkin',
      version: SOCKET_IO_SKIN_VERSION,
      compatibility: SOCKET_IO_COMPATIBILITY,
      createdAt: this.createdAt,
      uptimeMs: now() - this.createdAt,
      closed: this._closed,
      draining: this._draining,
      attachedServers: this._attachedServers.size,
      upgradeRegistrations: this._upgradeRegistrations.size,
      options: {
        path: this.options.path,
        dynamicNamespaces: this.options.dynamicNamespaces,
        namespaceQueryKey: this.options.namespaceQueryKey,
        compress: this.options.compress,
        webrtcEnabled: this.options.webrtc?.enabled !== false,
        stunEnabled: this.options.stun?.enabled === true
      },
      stats: { ...this.stats },
      engine: engineSnapshot,
      stun: options.includeStun === false ? null : this.stunSnapshot(),
      signaling: options.includeSignaling === false ? null : this.signalingSnapshot()
    };
  }

  metrics() {
    if (typeof this.io?.metrics === 'function') {
      return this.io.metrics();
    }

    return this.snapshot({
      includeStun: false,
      includeSignaling: false
    });
  }

  health() {
    const engineHealth = this.io?.health?.() || null;
    const stun = this.stunSnapshot();
    const signaling = this.signalingSnapshot();

    const ok =
      this._closed === false &&
      (engineHealth ? engineHealth.ok !== false : true);

    const payload = {
      ok,
      ready: ok && !this._draining,
      draining: this._draining,
      closed: this._closed,
      attachedServers: this._attachedServers.size,
      upgradeRegistrations: this._upgradeRegistrations.size,
      engine: engineHealth,
      stun,
      signaling,
      at: now()
    };

    this._emitLocal('health', payload);

    return payload;
  }

  compat() {
    return {
      version: SOCKET_IO_SKIN_VERSION,
      compatibility: SOCKET_IO_COMPATIBILITY,
      supportedApis: {
        ioOnConnection: true,
        ioEmitBroadcast: true,
        ioToRoomEmit: true,
        ioInRoomEmit: true,
        ioExceptEmit: true,
        namespaceOf: true,
        namespaceMiddleware: true,
        socketBroadcastEmit: true,
        socketBroadcastToRoomEmit: true,
        acknowledgements: 'socket-level',
        timeoutAcks: 'socket-level-when-EventSocket-supports-emitWithAck',
        redisAdapter: 'RawNode RedisClusterAdapter',
        wireProtocol: 'RawNode event protocol, not Socket.IO packet protocol'
      },
      unsupportedOrDifferent: {
        socketIoClientWireProtocol: false,
        socketIoEngineIoTransportFallbacks: false,
        longPollingFallback: false,
        binaryProtocolParity: 'RawNode supports binary frames, not Socket.IO binary packet encoding'
      }
    };
  }

  migrationGuide() {
    return [
      {
        socketIO: "io.on('connection', socket => {})",
        rawnode: "io.on('connection', socket => {})",
        notes: 'Same API shape.'
      },
      {
        socketIO: "io.emit('event', data)",
        rawnode: "io.emit('event', data)",
        notes: 'RawNode broadcasts through the root namespace. Wire protocol is RawNode-native.'
      },
      {
        socketIO: "io.to('room').emit('event', data)",
        rawnode: "io.to('room').emit('event', data)",
        notes: 'Same room broadcast pattern.'
      },
      {
        socketIO: "socket.broadcast.emit('event', data)",
        rawnode: "socket.broadcast.emit('event', data)",
        notes: 'This skin decorates connected sockets with broadcast helpers when possible.'
      },
      {
        socketIO: "io.of('/admin').use(auth)",
        rawnode: "io.of('/admin').use(auth)",
        notes: 'Same namespace middleware pattern.'
      },
      {
        socketIO: "io.of('/admin').to('dash').emit('metrics', data)",
        rawnode: "io.namespace('/admin').room('dash').emit('metrics', data)",
        notes: 'RawNode-native fluent helper.'
      },
      {
        socketIO: 'Redis adapter',
        rawnode: 'RedisClusterAdapter + RedisPresenceAdapter',
        notes: 'RawNode separates broadcast relay from distributed presence.'
      }
    ];
  }

  // ---------------------------------------------------------------------------
  // Decoration helpers
  // ---------------------------------------------------------------------------

  // _wireEngineEvents() {
  //   this.io.on?.('connection', (socket) => {
  //     this.stats.connections++;
  //     this._decorateSocket(socket);
  //     this._emitLocal('connection', socket);
  //     this._emitLocal('connect', socket);
  //   });

  //   this.io.on?.('disconnect', (socket, info) => {
  //     this.stats.disconnections++;
  //     this._emitLocal('disconnect', socket, info);
  //   });

  //   this.io.on?.('error', (error, meta) => {
  //     this._handleError(error, meta);
  //   });
  // }

    _wireEngineEvents() {
    this.io.on?.(
      'connection',
      (socket) => {
        this.stats.connections++;

        this._decorateSocket(
          socket,
        );

        this._emitLocal(
          'connection',
          socket,
        );

        this._emitLocal(
          'connect',
          socket,
        );
      },
    );

    this.io.on?.(
      'disconnect',
      (socket, info) => {
        this.stats.disconnections++;

        this._emitLocal(
          'disconnect',
          socket,
          info,
        );
      },
    );

    /*
     * Admission rejections are observable operational events, not runtime
     * failures. No default error-level logging occurs here.
     */
    this.io.on?.(
      'upgrade:rejected',
      (rejection) => {
        this._emitLocal(
          'upgrade:rejected',
          rejection,
        );
      },
    );

    this.io.on?.(
      'error',
      (error, meta) => {
        this._handleError(
          error,
          meta,
        );
      },
    );
  }

  _decorateNamespace(nsp) {
    if (!nsp || nsp.__rawnodeSocketIOSkinDecorated) return nsp;

    try {
      Object.defineProperty(nsp, '__rawnodeSocketIOSkinDecorated', {
        value: true,
        enumerable: false,
        configurable: true
      });
    } catch {}

    if (typeof nsp.middleware !== 'function') {
      nsp.middleware = (fn) => {
        nsp.use?.(fn);
        return nsp;
      };
    }

    if (typeof nsp.room !== 'function') {
      nsp.room = (room) => {
        return new RawNodeNamespaceFluent(this, nsp.name || '/').room(room);
      };
    }

    if (typeof nsp.in !== 'function' && typeof nsp.to === 'function') {
      nsp.in = (room) => nsp.to(room);
    }

    if (typeof nsp.broadcast !== 'function') {
      nsp.broadcast = (event, data, options = {}) => {
        return this._broadcast(nsp.name || '/', event, data, {
          rooms: new Set(),
          exceptIds: new Set(),
          flags: options
        });
      };
    }

    if (typeof nsp.snapshot !== 'function') {
      nsp.snapshot = () => ({
        name: nsp.name,
        sockets: nsp.sockets?.size || 0,
        rooms: typeof nsp.rooms?.allRooms === 'function'
          ? nsp.rooms.allRooms()
          : []
      });
    }

    return nsp;
  }

  _decorateSocket(socket) {
    if (!socket || socket.__rawnodeSocketIOSkinDecorated) return socket;

    try {
      Object.defineProperty(socket, '__rawnodeSocketIOSkinDecorated', {
        value: true,
        enumerable: false,
        configurable: true
      });
    } catch {}

    const nspName = socket.nsp?.name || socket.namespace || '/';

    if (!socket.io) socket.io = this;
    if (!socket.server) socket.server = this;

    if (!socket.handshake) {
      socket.handshake = {
        time: now(),
        query: {},
        headers: {},
        address: null
      };
    }

    if (!socket.data || typeof socket.data !== 'object') {
      socket.data = Object.create(null);
    }

    const broadcastFactory = () => {
      const exceptIds = new Set([socket.id, socket.sid].filter(Boolean));

      return {
        emit: (event, data) => {
          return this._broadcast(nspName, event, data, {
            rooms: new Set(),
            exceptIds
          });
        },

        to: (room) => {
          return new SkinBroadcastOperator(
            this,
            nspName,
            new Set(normalizeRooms(room)),
            new Set(exceptIds)
          );
        },

        in: (room) => {
          return new SkinBroadcastOperator(
            this,
            nspName,
            new Set(normalizeRooms(room)),
            new Set(exceptIds)
          );
        },

        except: (other) => {
          const next = new Set(exceptIds);
          for (const id of normalizeSocketIds(other)) next.add(id);

          return new SkinBroadcastOperator(
            this,
            nspName,
            new Set(),
            next
          );
        }
      };
    };

    try {
      Object.defineProperty(socket, 'broadcast', {
        configurable: true,
        enumerable: false,
        get: broadcastFactory
      });
    } catch {
      try {
        socket.broadcast = broadcastFactory();
      } catch {}
    }

    if (typeof socket.disconnect !== 'function') {
      socket.disconnect = (code = 1000, reason = 'Socket disconnected') => {
        try {
          socket.conn?.close?.(code, reason);
        } catch {}
        return socket;
      };
    }

    return socket;
  }

  _handleError(error, meta = null) {
    this.stats.errors++;

    const payload = {
      error,
      message: error?.message || String(error),
      meta,
      at: now()
    };

    try {
      this.options.onError?.(error, payload, this);
    } catch {}

    try {
      this.options.hooks?.error?.(error, payload, this);
    } catch {}

    try {
      this.options.logger?.error?.('[SocketIOSkin]', payload);
    } catch {}

    if (super.listenerCount('error') > 0) {
      try {
        super.emit('error', error, payload);
      } catch {}
    }
  }
}

export default SocketIOSkin;
