'use strict';
// src/ws/presence/redis-presence.js

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { createClient } from '#redis';

function now() {
  return Date.now();
}

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function normalizePrefix(prefix) {
  let p = String(prefix || 'rawnode:');
  if (!p.endsWith(':')) p += ':';
  return p;
}

function normalizeNamespace(nsp) {
  let value = String(nsp || '/').trim();
  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;
  if (value.length > 1 && value.endsWith('/')) value = value.slice(0, -1);
  return value;
}

function normalizeRoom(room) {
  const value = String(room ?? '').trim();
  if (!value) throw new Error('[RedisPresenceAdapter] room is required');
  return value;
}

function socketId(socketOrId) {
  if (typeof socketOrId === 'string') return socketOrId;
  if (!socketOrId) return null;
  return socketOrId.id ?? socketOrId.sid ?? null;
}

function encodePart(value) {
  return Buffer.from(String(value ?? ''), 'utf8').toString('base64url');
}

function decodePart(value) {
  return Buffer.from(String(value ?? ''), 'base64url').toString('utf8');
}

function safeJson(value) {
  try {
    return JSON.stringify(value ?? null);
  } catch {
    return 'null';
  }
}

function safeParseJson(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function hashArrayToObject(items) {
  const out = Object.create(null);
  if (!Array.isArray(items)) return out;

  for (let i = 0; i < items.length; i += 2) {
    const key = items[i];
    const value = items[i + 1];
    if (key == null) continue;
    out[String(key)] = value;
  }

  return out;
}

/**
 * RedisPresenceAdapter
 * ---------------------------------------------------------------------------
 * Separate from RoomManager and RedisClusterAdapter:
 * - RoomManager remains local, synchronous, and fast.
 * - RedisClusterAdapter remains broadcast-focused.
 * - RedisPresenceAdapter maintains distributed room membership/presence.
 *
 * Redis data model:
 *
 *   rawnode:ws:presence:nodes
 *     Set<nodeId>
 *
 *   rawnode:ws:presence:node:<nodeId>:heartbeat
 *     String "1" with EX ttl
 *
 *   rawnode:ws:presence:node:<nodeId>:sockets
 *     Set<token>
 *
 *   rawnode:ws:presence:room:<nsp64>:<room64>
 *     Set<token>
 *
 *   rawnode:ws:presence:socket:<token>:rooms
 *     Set<room>
 *
 *   rawnode:ws:presence:socket:<token>:meta
 *     Hash: token, nodeId, nsp, socketId, userId, data, connectedAt, updatedAt
 */
export class RedisPresenceAdapter extends EventEmitter {
  constructor(redisOptions = {}, options = {}) {
    super();

    // this.redisOptions = redisOptions || {};

    // this.options = {
    //   prefix: normalizePrefix(options.prefix || 'rawnode:'),
    //   nodeId: options.nodeId || process.env.NODE_ID || randomUUID(),

    //   /**
    //    * Heartbeat marks this node alive.
    //    * Other nodes treat a missing heartbeat key as dead and clean the node index.
    //    */
    //   heartbeatMs: toPositiveInt(options.heartbeatMs, 10_000),
    //   nodeTtlMs: toPositiveInt(options.nodeTtlMs, 30_000),
    //   cleanupIntervalMs: toPositiveInt(options.cleanupIntervalMs, 30_000),

    //   /**
    //    * Publish aggregate presence events into Redis pub/sub.
    //    */
    //   publishEvents: options.publishEvents !== false,

    //   /**
    //    * Optional custom metadata extractor:
    //    *   meta(socket) => object
    //    */
    //   meta: typeof options.meta === 'function' ? options.meta : null,

    //   /**
    //    * Optional logger.
    //    */
    //   logger: options.logger || console,

    //   ...options
    // };

    // this.prefix = this.options.prefix;
    // this.nodeId = this.options.nodeId;


        this.redisOptions = redisOptions || {};

    const rawOptions = options && typeof options === 'object' ? options : {};

    const heartbeatMs = toPositiveInt(rawOptions.heartbeatMs, 10_000);
    const nodeTtlMs = toPositiveInt(
      rawOptions.nodeTtlMs,
      Math.max(30_000, heartbeatMs * 3)
    );

    const normalizedNodeId = String(
      rawOptions.nodeId ?? process.env.NODE_ID ?? randomUUID()
    ).trim() || randomUUID();

    this.options = {
      ...rawOptions,

      prefix: normalizePrefix(rawOptions.prefix || 'rawnode:'),
      nodeId: normalizedNodeId,

      /**
       * Heartbeat marks this node alive.
       * Other nodes treat a missing heartbeat key as dead and clean the node index.
       */
      heartbeatMs,
      nodeTtlMs,
      cleanupIntervalMs: toPositiveInt(rawOptions.cleanupIntervalMs, 30_000),

      /**
       * Publish aggregate presence events into Redis pub/sub.
       */
      publishEvents: rawOptions.publishEvents !== false,

      /**
       * Optional custom metadata extractor:
       *   meta(socket) => object
       */
      meta: typeof rawOptions.meta === 'function' ? rawOptions.meta : null,

      /**
       * Optional logger.
       */
      logger: rawOptions.logger || console
    };

    this.prefix = this.options.prefix;
    this.nodeId = this.options.nodeId;

    this.base = `${this.prefix}ws:presence`;
    this.channel = `${this.base}:events`;

    this.client = options.client || createClient(this.redisOptions);

    this._started = false;
    this._heartbeatTimer = null;
    this._cleanupTimer = null;

    /**
     * namespace name -> disposer
     */
    this._namespaceDisposers = new Map();

    /**
     * token -> { nsp, socketId, socket }
     */
    this._localSockets = new Map();

    this.stats = {
      joins: 0,
      leaves: 0,
      leaveAll: 0,
      touches: 0,
      staleNodesCleaned: 0,
      errors: 0
    };

    this.setMaxListeners(0);
  }

  // ---------------------------------------------------------------------------
  // RealtimeIO plugin contract
  // ---------------------------------------------------------------------------

  register(io) {
    this.io = io;

    this.start();

    if (io && io._namespaces && typeof io._namespaces.values === 'function') {
      for (const ns of io._namespaces.values()) {
        this.onNamespace(ns);
      }
    }

    io.presence = this;

    return this;
  }

  onNamespace(ns) {
    return this.attachNamespace(ns);
  }

  onSocket({ nsp, socket }) {
    if (!nsp || !socket) return;

    const rooms = this._readLocalRooms(nsp, socket);

    for (const room of rooms) {
      this._safe(this.join(nsp.name, room, socket));
    }
  }

  onDisconnect({ nsp, socket }) {
    if (!nsp || !socket) return;
    this._safe(this.removeSocket(nsp.name, socket, { reason: 'disconnect' }));
  }

  // ---------------------------------------------------------------------------
  // Namespace attachment
  // ---------------------------------------------------------------------------

  attachNamespace(ns) {
    if (!ns || typeof ns.name !== 'string') return this;

    const nspName = normalizeNamespace(ns.name);
    const previous = this._namespaceDisposers.get(nspName);

    /**
     * If namespace already attached to the same RoomManager, do nothing.
     * If Namespace.rooms changed, detach old listeners and attach to new manager.
     */
    if (previous && previous.rooms === ns.rooms) {
      ns.presence = this.namespace(nspName);
      return this;
    }

    if (previous) {
      previous.dispose();
      this._namespaceDisposers.delete(nspName);
    }

    const rooms = ns.rooms;
    const disposers = [];

    if (rooms && typeof rooms.on === 'function') {
      const onJoin = (event) => {
        if (!event?.room || !event?.socket) return;
        this._safe(this.join(nspName, event.room, event.socket));
      };

      const onLeave = (event) => {
        if (!event?.room || !event?.socket) return;
        this._safe(this.leave(nspName, event.room, event.socket));
      };

      const onLeaveAll = (event) => {
        if (!event?.socket) return;
        this._safe(this.removeSocket(nspName, event.socket, { reason: 'leaveAll' }));
      };

      const onClear = (event) => {
        if (!event?.room) return;
        this._safe(this.clearRoom(nspName, event.room));
      };

      rooms.on('room:join', onJoin);
      rooms.on('room:leave', onLeave);
      rooms.on('socket:leaveAll', onLeaveAll);
      rooms.on('room:clear', onClear);

      disposers.push(() => rooms.off?.('room:join', onJoin));
      disposers.push(() => rooms.off?.('room:leave', onLeave));
      disposers.push(() => rooms.off?.('socket:leaveAll', onLeaveAll));
      disposers.push(() => rooms.off?.('room:clear', onClear));
    }

    const dispose = () => {
      for (const off of disposers) {
        try { off(); } catch {}
      }
    };

    this._namespaceDisposers.set(nspName, { rooms, dispose });
    ns.presence = this.namespace(nspName);

    this.emit('namespace:attached', { nsp: nspName });

    return this;
  }

  namespace(nspName) {
    const nsp = normalizeNamespace(nspName);

    return {
      join: (room, socket) => this.join(nsp, room, socket),
      leave: (room, socket) => this.leave(nsp, room, socket),
      removeSocket: (socketOrId, options = {}) => this.removeSocket(nsp, socketOrId, options),
      clearRoom: (room) => this.clearRoom(nsp, room),

      count: (room) => this.count(nsp, room),
      members: (room, options = {}) => this.members(nsp, room, options),
      has: (room, socketOrId) => this.has(nsp, room, socketOrId),
      roomsFor: (socketOrId, options = {}) => this.roomsFor(nsp, socketOrId, options),
      byUser: (userId, options = {}) => this.byUser(nsp, userId, options),
      snapshot: (room, options = {}) => this.snapshot(nsp, room, options)
    };
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  start() {
    if (this._started) return this;
    this._started = true;

    this._safe(this._touchNode());

    this._heartbeatTimer = setInterval(() => {
      this._safe(this._heartbeat());
    }, this.options.heartbeatMs);

    this._cleanupTimer = setInterval(() => {
      this._safe(this.cleanupStaleNodes());
    }, this.options.cleanupIntervalMs);

    this._heartbeatTimer.unref?.();
    this._cleanupTimer.unref?.();

    this.emit('start', { nodeId: this.nodeId });

    return this;
  }

  async stop({ cleanupNode = true } = {}) {
    if (!this._started) return;
    this._started = false;

    clearInterval(this._heartbeatTimer);
    clearInterval(this._cleanupTimer);

    this._heartbeatTimer = null;
    this._cleanupTimer = null;

    for (const entry of this._namespaceDisposers.values()) {
      try { entry.dispose(); } catch {}
    }

    this._namespaceDisposers.clear();

    if (cleanupNode) {
      await this.cleanupNode(this.nodeId, { publish: true });
    }

    this._localSockets.clear();

    try { await this.client.quit?.(); } catch {}

    this.emit('stop', { nodeId: this.nodeId });
  }

  async close() {
    return this.stop();
  }

  // ---------------------------------------------------------------------------
  // Presence write path
  // ---------------------------------------------------------------------------

  async join(nspName, room, socket) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);
    const id = socketId(socket);

    if (!id) return false;

    const token = this._token(nsp, id, this.nodeId);
    const meta = this._buildSocketMeta(nsp, id, socket, token);

    this._localSockets.set(token, { nsp, socketId: id, socket });

    const commands = [
      ['SADD', this._nodesKey(), this.nodeId],
      ['SET', this._nodeHeartbeatKey(this.nodeId), '1', 'EX', this._ttlSeconds()],
      ['SADD', this._nodeSocketsKey(this.nodeId), token],
      ['SADD', this._roomKey(nsp, roomName), token],
      ['SADD', this._roomsIndexKey(nsp), roomName],
      ['SADD', this._socketRoomsKey(token), roomName],
      [
        'HSET',
        this._socketMetaKey(token),
        'token', token,
        'nodeId', this.nodeId,
        'nsp', nsp,
        'socketId', id,
        'sid', meta.sid || '',
        'userId', meta.userId || '',
        'address', meta.address || '',
        'connectedAt', String(meta.connectedAt || now()),
        'updatedAt', String(now()),
        'data', safeJson(meta.data || null)
      ]
    ];

    if (meta.userId) {
      commands.push(['SADD', this._userKey(nsp, meta.userId), token]);
    }

    await this._pipeline(commands);

    this.stats.joins++;

    const event = {
      type: 'join',
      nodeId: this.nodeId,
      nsp,
      room: roomName,
      socketId: id,
      token,
      userId: meta.userId || null,
      at: now()
    };

    this.emit('join', event);
    await this._publish(event);

    return true;
  }

  async leave(nspName, room, socketOrId, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);
    const id = socketId(socketOrId);

    if (!id) return false;

    const token = options.token || this._token(nsp, id, options.nodeId || this.nodeId);

    await this._pipeline([
      ['SREM', this._roomKey(nsp, roomName), token],
      ['SREM', this._socketRoomsKey(token), roomName]
    ]);

    const remaining = await this._scard(this._socketRoomsKey(token));

    if (remaining <= 0) {
      await this._removeToken(token, {
        publish: false,
        reason: options.reason || 'left-last-room'
      });
    }

    this.stats.leaves++;

    const event = {
      type: 'leave',
      nodeId: this.nodeId,
      nsp,
      room: roomName,
      socketId: id,
      token,
      at: now()
    };

    this.emit('leave', event);
    await this._publish(event);

    return true;
  }

  async removeSocket(nspName, socketOrId, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const id = socketId(socketOrId);

    if (!id) return false;

    const token = options.token || this._token(nsp, id, options.nodeId || this.nodeId);

    await this._removeToken(token, {
      publish: options.publish !== false,
      reason: options.reason || 'removeSocket'
    });

    return true;
  }

  async clearRoom(nspName, room) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);
    const roomKey = this._roomKey(nsp, roomName);

    const tokens = await this._smembers(roomKey);

    for (const token of tokens) {
      await this._send(['SREM', this._socketRoomsKey(token), roomName]);
      const remaining = await this._scard(this._socketRoomsKey(token));
      if (remaining <= 0) {
        await this._removeToken(token, {
          publish: false,
          reason: 'room-clear'
        });
      }
    }

    await this._send(['DEL', roomKey]);

    const event = {
      type: 'room:clear',
      nodeId: this.nodeId,
      nsp,
      room: roomName,
      count: tokens.length,
      at: now()
    };

    this.emit('room:clear', event);
    await this._publish(event);

    return tokens.length;
  }

  async touch(nspName, socketOrId, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const id = socketId(socketOrId);
    if (!id) return false;

    const token = options.token || this._token(nsp, id, options.nodeId || this.nodeId);

    await this._send([
      'HSET',
      this._socketMetaKey(token),
      'updatedAt', String(now())
    ]);

    this.stats.touches++;
    return true;
  }

  // ---------------------------------------------------------------------------
  // Presence read path
  // ---------------------------------------------------------------------------

  async count(nspName, room) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);
    return this._scard(this._roomKey(nsp, roomName));
  }

  async members(nspName, room, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);

    const tokens = await this._smembers(this._roomKey(nsp, roomName));

    if (options.withMeta !== true) {
      return tokens
        .map((token) => this._parseToken(token))
        .filter(Boolean)
        .map((entry) => entry.socketId);
    }

    const out = [];

    for (const token of tokens) {
      const meta = await this._metaForToken(token);
      if (!meta) continue;
      out.push(meta);
    }

    return out;
  }

  async has(nspName, room, socketOrId) {
    const id = socketId(socketOrId);
    if (!id) return false;

    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);
    const tokens = await this._smembers(this._roomKey(nsp, roomName));

    return tokens.some((token) => {
      const parsed = this._parseToken(token);
      return parsed && parsed.socketId === id;
    });
  }

  async roomsFor(nspName, socketOrId, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const id = socketId(socketOrId);
    if (!id) return [];

    const token = options.token || this._token(nsp, id, options.nodeId || this.nodeId);
    return this._smembers(this._socketRoomsKey(token));
  }

  async byUser(nspName, userId, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const id = String(userId ?? '').trim();
    if (!id) return [];

    const tokens = await this._smembers(this._userKey(nsp, id));

    if (options.withMeta !== true) {
      return tokens
        .map((token) => this._parseToken(token))
        .filter(Boolean)
        .map((entry) => entry.socketId);
    }

    const out = [];

    for (const token of tokens) {
      const meta = await this._metaForToken(token);
      if (meta) out.push(meta);
    }

    return out;
  }

  async snapshot(nspName, room, options = {}) {
    const nsp = normalizeNamespace(nspName);
    const roomName = normalizeRoom(room);

    const members = await this.members(nsp, roomName, {
      withMeta: options.withMeta === true
    });

    return {
      nsp,
      room: roomName,
      count: members.length,
      members,
      at: now()
    };
  }

  // ---------------------------------------------------------------------------
  // Node cleanup
  // ---------------------------------------------------------------------------

  async cleanupStaleNodes() {
    const nodes = await this._smembers(this._nodesKey());
    let cleaned = 0;

    for (const nodeId of nodes) {
      if (!nodeId || nodeId === this.nodeId) continue;

      const alive = await this._send(['GET', this._nodeHeartbeatKey(nodeId)]);
      if (alive) continue;

      await this.cleanupNode(nodeId, { publish: true, stale: true });
      cleaned++;
    }

    if (cleaned > 0) {
      this.stats.staleNodesCleaned += cleaned;
      this.emit('stale:nodes:cleaned', { count: cleaned, at: now() });
    }

    return cleaned;
  }

  async cleanupNode(nodeId = this.nodeId, options = {}) {
    const id = String(nodeId || '').trim();
    if (!id) return 0;

    const tokens = await this._smembers(this._nodeSocketsKey(id));

    for (const token of tokens) {
      await this._removeToken(token, {
        publish: false,
        reason: options.stale ? 'stale-node' : 'node-cleanup'
      });
    }

    await this._pipeline([
      ['DEL', this._nodeSocketsKey(id)],
      ['DEL', this._nodeHeartbeatKey(id)],
      ['SREM', this._nodesKey(), id]
    ]);

    const event = {
      type: options.stale ? 'node:stale-cleaned' : 'node:cleaned',
      nodeId: id,
      count: tokens.length,
      at: now()
    };

    this.emit(event.type, event);

    if (options.publish !== false) {
      await this._publish(event);
    }

    return tokens.length;
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  async _heartbeat() {
    await this._touchNode();

    /**
     * Refresh updatedAt for local sockets.
     * This is intentionally metadata-only and does not touch room sets.
     */
    const ts = String(now());
    const commands = [];

    for (const token of this._localSockets.keys()) {
      commands.push(['HSET', this._socketMetaKey(token), 'updatedAt', ts]);
    }

    if (commands.length) {
      await this._pipeline(commands);
    }
  }

  async _touchNode() {
    await this._pipeline([
      ['SADD', this._nodesKey(), this.nodeId],
      ['SET', this._nodeHeartbeatKey(this.nodeId), '1', 'EX', this._ttlSeconds()]
    ]);
  }

  async _removeToken(token, options = {}) {
    const parsed = this._parseToken(token);
    if (!parsed) return false;

    const meta = await this._metaForToken(token);
    const rooms = await this._smembers(this._socketRoomsKey(token));

    const commands = [];

    for (const room of rooms) {
      commands.push(['SREM', this._roomKey(parsed.nsp, room), token]);
    }

    commands.push(['DEL', this._socketRoomsKey(token)]);
    commands.push(['DEL', this._socketMetaKey(token)]);
    commands.push(['SREM', this._nodeSocketsKey(parsed.nodeId), token]);

    if (meta?.userId) {
      commands.push(['SREM', this._userKey(parsed.nsp, meta.userId), token]);
    }

    await this._pipeline(commands);

    this._localSockets.delete(token);

    const event = {
      type: 'socket:remove',
      nodeId: parsed.nodeId,
      nsp: parsed.nsp,
      socketId: parsed.socketId,
      token,
      rooms,
      reason: options.reason || 'remove',
      at: now()
    };

    this.emit('socket:remove', event);

    if (options.publish !== false) {
      await this._publish(event);
    }

    return true;
  }

  _readLocalRooms(nsp, socket) {
    try {
      if (nsp?.rooms && typeof nsp.rooms.roomsFor === 'function') {
        return nsp.rooms.roomsFor(socket);
      }
    } catch {}

    return [];
  }

  _buildSocketMeta(nsp, id, socket, token) {
    const data = socket?.data || {};
    const handshake = socket?.handshake || {};
    const user =
      data.user ||
      data.auth?.user ||
      handshake.user ||
      handshake.auth?.user ||
      null;

    const userId =
      data.userId ??
      data.auth?.userId ??
      user?.id ??
      user?._id ??
      handshake.userId ??
      null;

    let custom = null;

    if (this.options.meta) {
      try {
        custom = this.options.meta(socket);
      } catch {
        custom = null;
      }
    } else {
      custom = data.presence || null;
    }

    return {
      token,
      nodeId: this.nodeId,
      nsp,
      socketId: id,
      sid: socket?.sid || '',
      userId: userId != null ? String(userId) : '',
      address: handshake.address || socket?.request?.socket?.remoteAddress || '',
      connectedAt: handshake.time || now(),
      data: custom
    };
  }

  async _metaForToken(token) {
    const raw = await this._send(['HGETALL', this._socketMetaKey(token)]);
    const obj = hashArrayToObject(raw);

    if (!obj.token) return null;

    return {
      token: obj.token,
      nodeId: obj.nodeId || '',
      nsp: obj.nsp || '',
      socketId: obj.socketId || '',
      sid: obj.sid || '',
      userId: obj.userId || null,
      address: obj.address || '',
      connectedAt: Number(obj.connectedAt || 0),
      updatedAt: Number(obj.updatedAt || 0),
      data: safeParseJson(obj.data, null)
    };
  }

  async _publish(event) {
    if (!this.options.publishEvents) return;
    try {
      await this._send(['PUBLISH', this.channel, safeJson(event)]);
    } catch (error) {
      this._handleError(error);
    }
  }

  _safe(promise) {
    Promise.resolve(promise).catch((error) => this._handleError(error));
  }

  _handleError(error) {
    this.stats.errors++;

    if (this.listenerCount('error') > 0) {
      this.emit('error', error);
    }

    try {
      this.options.logger?.warn?.('[RedisPresenceAdapter] error', error);
    } catch {}
  }

  async _pipeline(commands) {
    const tasks = [];

    for (const command of commands) {
      if (!Array.isArray(command) || command.length === 0) continue;
      tasks.push(this._send(command));
    }

    if (tasks.length === 0) return [];
    return Promise.all(tasks);
  }

   _normalizeCommand(args) {
    if (!Array.isArray(args) || args.length === 0) {
      throw new Error('[RedisPresenceAdapter] Redis command must be a non-empty array');
    }

    for (let i = 0; i < args.length; i++) {
      if (args[i] === undefined) {
        const command = String(args[0] || 'UNKNOWN').toUpperCase();

        throw new Error(
          `[RedisPresenceAdapter] Redis command "${command}" has undefined argument at index ${i}`
        );
      }
    }

    return args;
  }

  async _send(args) {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw new Error('[RedisPresenceAdapter] Redis client must expose sendCommand(args)');
    }

    return this.client.sendCommand(this._normalizeCommand(args));
  }

  async _smembers(key) {
    const out = await this._send(['SMEMBERS', key]);
    return Array.isArray(out) ? out.map(String) : [];
  }

  async _scard(key) {
    const out = await this._send(['SCARD', key]);
    const n = Number(out);
    return Number.isFinite(n) ? n : 0;
  }

   _ttlSeconds() {
    const ttlMs = toPositiveInt(
      this.options.nodeTtlMs,
      Math.max(30_000, toPositiveInt(this.options.heartbeatMs, 10_000) * 3)
    );

    return Math.max(1, Math.ceil(ttlMs / 1000));
  }

  _token(nsp, socketIdValue, nodeId = this.nodeId) {
    return [
      encodePart(nodeId),
      encodePart(normalizeNamespace(nsp)),
      encodePart(socketIdValue)
    ].join('.');
  }

  _parseToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;

    try {
      return {
        nodeId: decodePart(parts[0]),
        nsp: normalizeNamespace(decodePart(parts[1])),
        socketId: decodePart(parts[2])
      };
    } catch {
      return null;
    }
  }

  _nodesKey() {
    return `${this.base}:nodes`;
  }

  _nodeHeartbeatKey(nodeId) {
    return `${this.base}:node:${encodePart(nodeId)}:heartbeat`;
  }

  _nodeSocketsKey(nodeId) {
    return `${this.base}:node:${encodePart(nodeId)}:sockets`;
  }

  _roomsIndexKey(nsp) {
    return `${this.base}:rooms:${encodePart(normalizeNamespace(nsp))}`;
  }

  _roomKey(nsp, room) {
    return `${this.base}:room:${encodePart(normalizeNamespace(nsp))}:${encodePart(normalizeRoom(room))}`;
  }

  _socketRoomsKey(token) {
    return `${this.base}:socket:${token}:rooms`;
  }

  _socketMetaKey(token) {
    return `${this.base}:socket:${token}:meta`;
  }

  _userKey(nsp, userId) {
    return `${this.base}:user:${encodePart(normalizeNamespace(nsp))}:${encodePart(userId)}`;
  }
}
