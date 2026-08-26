'use strict';

// src/ws/skins/events/room-manager.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

const CLOSED_READY_STATES = new Set(['CLOSED', 'CLOSING', 'closed', 'closing']);

function now() {
  return Date.now();
}

function normalizeRoom(room) {
  const name = String(room ?? '').trim();
  if (!name) {
    throw new Error('[RoomManager] room name is required');
  }
  return name;
}

function socketId(socket) {
  if (!socket) return null;
  return socket.id ?? socket.sid ?? null;
}

function byteLength(message) {
  if (Buffer.isBuffer(message)) return message.length;
  if (typeof message === 'string') return Buffer.byteLength(message);
  return Buffer.byteLength(String(message));
}

function isSocketWritable(socket) {
  if (!socket) return false;

  if (socket.readyState && CLOSED_READY_STATES.has(socket.readyState)) {
    return false;
  }

  if (socket.conn?.isClosed === true) return false;
  if (socket.isClosed === true) return false;

  return typeof socket.rawSend === 'function';
}

/**
 * Observable, indexed, zero-dependency room manager.
 *
 * Backward-compatible with the original API:
 * - join(room, socket)
 * - leave(room, socket)
 * - leaveAll(socket)
 * - has(room, socket)
 * - size(room)
 * - members(room)
 * - allRooms()
 * - broadcast(room, message, senderSocket?)
 *
 * New capabilities:
 * - EventEmitter observability
 * - reverse socket->rooms index
 * - room metadata
 * - snapshots/metrics
 * - optional room capacity limits
 * - safe broadcast summaries
 */
export class RoomManager extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = {
      observable: options.observable !== false,

      /**
       * Keep default compatible with previous behavior:
       * previous broadcast() called rawSend() without checking readyState.
       * You may enable this later with:
       *   new RoomManager({ skipClosedSockets: true })
       */
      skipClosedSockets: options.skipClosedSockets === true,

      /**
       * 0 means unlimited.
       */
      maxRooms: Number.isFinite(options.maxRooms) ? Math.max(0, options.maxRooms) : 0,
      maxSocketsPerRoom: Number.isFinite(options.maxSocketsPerRoom)
        ? Math.max(0, options.maxSocketsPerRoom)
        : 0,

      /**
       * If true, RoomManager emits "room:error" when socket.rawSend throws.
       */
      emitErrors: options.emitErrors !== false,

      /**
       * If true, broadcast returns detailed socket ids.
       * Default false to avoid allocations on hot paths.
       */
      detailedBroadcastResult: options.detailedBroadcastResult === true,

      /**
       * Optional namespace name for observability payloads.
       */
      namespace: options.namespace || null,

      ...options
    };

    /**
     * room -> Set<EventSocket>
     */
    this.rooms = new Map();

    /**
     * EventSocket -> Set<room>
     *
     * WeakMap avoids preventing sockets from being garbage collected.
     */
    this.socketRooms = new WeakMap();

    /**
     * room -> metadata
     */
    this.meta = new Map();

    /**
     * Cheap counters for observability dashboards.
     */
    this.stats = {
      roomsCreated: 0,
      roomsDeleted: 0,
      joins: 0,
      duplicateJoins: 0,
      leaves: 0,
      leaveAllCalls: 0,
      broadcasts: 0,
      broadcastRecipients: 0,
      broadcastSkipped: 0,
      broadcastErrors: 0
    };

    this.setMaxListeners(
      Number.isFinite(options.maxListeners)
        ? options.maxListeners
        : 0
    );
  }

  // ---------------------------------------------------------------------------
  // Observability
  // ---------------------------------------------------------------------------

  /**
   * Subscribe to all RoomManager events.
   *
   * Usage:
   *   rooms.onAny((event, payload) => {})
   */
  onAny(fn) {
    if (typeof fn !== 'function') return () => {};
    this.on('*', fn);
    return () => this.off('*', fn);
  }

  _hasObservers(event) {
    if (!this.options.observable) return false;
    return this.listenerCount(event) > 0 || this.listenerCount('*') > 0;
  }

  _emitRoomEvent(event, factory) {
    if (!this._hasObservers(event)) return;

    let payload;
    try {
      payload = typeof factory === 'function' ? factory() : factory;
    } catch {
      return;
    }

    try {
      super.emit(event, payload);
      super.emit('*', event, payload);
    } catch {
      // RoomManager observability must never crash hot realtime paths.
    }
  }

  // ---------------------------------------------------------------------------
  // Internal room/socket indexing
  // ---------------------------------------------------------------------------

  _roomMeta(room) {
    let m = this.meta.get(room);

    if (!m) {
      const ts = now();
      m = {
        room,
        namespace: this.options.namespace,
        createdAt: ts,
        updatedAt: ts,
        lastJoinAt: 0,
        lastLeaveAt: 0,
        lastBroadcastAt: 0,
        joins: 0,
        leaves: 0,
        broadcasts: 0
      };
      this.meta.set(room, m);
    }

    return m;
  }

  _ensureRoom(room) {
    const name = normalizeRoom(room);

    let set = this.rooms.get(name);

    if (!set) {
      if (this.options.maxRooms > 0 && this.rooms.size >= this.options.maxRooms) {
        throw new Error(`[RoomManager] maxRooms exceeded (${this.options.maxRooms})`);
      }

      set = new Set();
      this.rooms.set(name, set);
      this._roomMeta(name);

      this.stats.roomsCreated++;

      this._emitRoomEvent('room:create', () => ({
        room: name,
        namespace: this.options.namespace,
        rooms: this.rooms.size,
        at: now()
      }));
    }

    return { room: name, set };
  }

  _getSocketRooms(socket, create = false) {
    let set = this.socketRooms.get(socket);

    if (!set && create) {
      set = new Set();
      this.socketRooms.set(socket, set);
    }

    return set || null;
  }

  _deleteRoomIfEmpty(room, set) {
    if (set && set.size > 0) return false;

    this.rooms.delete(room);
    this.meta.delete(room);

    this.stats.roomsDeleted++;

    this._emitRoomEvent('room:empty', () => ({
      room,
      namespace: this.options.namespace,
      rooms: this.rooms.size,
      at: now()
    }));

    return true;
  }

  // ---------------------------------------------------------------------------
  // Core API: membership
  // ---------------------------------------------------------------------------

  /**
   * Join socket to room.
   *
   * @returns {boolean} true if newly joined, false if already present.
   */
  join(room, socket) {
    if (!socket) return false;

    const { room: name, set } = this._ensureRoom(room);

    if (set.has(socket)) {
      this.stats.duplicateJoins++;
      return false;
    }

    if (this.options.maxSocketsPerRoom > 0 && set.size >= this.options.maxSocketsPerRoom) {
      throw new Error(`[RoomManager] room "${name}" is full (${this.options.maxSocketsPerRoom})`);
    }

    set.add(socket);

    const sr = this._getSocketRooms(socket, true);
    sr.add(name);

    const ts = now();
    const m = this._roomMeta(name);
    m.updatedAt = ts;
    m.lastJoinAt = ts;
    m.joins++;

    this.stats.joins++;

    this._emitRoomEvent('room:join', () => ({
      room: name,
      namespace: this.options.namespace,
      socket,
      socketId: socketId(socket),
      size: set.size,
      at: ts
    }));

    return true;
  }

  /**
   * Join socket to multiple rooms.
   *
   * @returns {number} number of newly joined rooms.
   */
  joinMany(rooms, socket) {
    if (!Array.isArray(rooms)) rooms = [rooms];

    let joined = 0;
    for (const room of rooms) {
      if (this.join(room, socket)) joined++;
    }

    return joined;
  }

  /**
   * Leave one room.
   *
   * @returns {boolean} true if membership existed and was removed.
   */
  leave(room, socket) {
    if (!socket) return false;

    const name = normalizeRoom(room);
    const set = this.rooms.get(name);

    if (!set || !set.has(socket)) return false;

    set.delete(socket);

    const sr = this._getSocketRooms(socket, false);
    if (sr) sr.delete(name);

    const ts = now();
    const m = this.meta.get(name);
    if (m) {
      m.updatedAt = ts;
      m.lastLeaveAt = ts;
      m.leaves++;
    }

    this.stats.leaves++;

    this._emitRoomEvent('room:leave', () => ({
      room: name,
      namespace: this.options.namespace,
      socket,
      socketId: socketId(socket),
      size: set.size,
      at: ts
    }));

    this._deleteRoomIfEmpty(name, set);

    return true;
  }

  /**
   * Leave all rooms for one socket.
   *
   * Uses reverse index instead of scanning every room.
   *
   * @returns {number} number of rooms left.
   */
  leaveAll(socket) {
    if (!socket) return 0;

    this.stats.leaveAllCalls++;

    const sr = this._getSocketRooms(socket, false);

    // Fallback compatibility: if socketRooms was not populated for some reason,
    // scan all rooms just like the old implementation.
    if (!sr || sr.size === 0) {
      let left = 0;

      for (const [room, set] of this.rooms) {
        if (!set.has(socket)) continue;
        set.delete(socket);
        left++;
        this.stats.leaves++;

        const m = this.meta.get(room);
        if (m) {
          const ts = now();
          m.updatedAt = ts;
          m.lastLeaveAt = ts;
          m.leaves++;
        }

        this._deleteRoomIfEmpty(room, set);
      }

      return left;
    }

    const rooms = Array.from(sr);
    let left = 0;

    for (const room of rooms) {
      if (this.leave(room, socket)) left++;
    }

    sr.clear();

    this._emitRoomEvent('socket:leaveAll', () => ({
      namespace: this.options.namespace,
      socket,
      socketId: socketId(socket),
      rooms,
      count: left,
      at: now()
    }));

    return left;
  }

  /**
   * Remove all sockets from a specific room.
   *
   * @returns {number} number of sockets removed.
   */
  clear(room) {
    const name = normalizeRoom(room);
    const set = this.rooms.get(name);
    if (!set) return 0;

    const sockets = Array.from(set);

    for (const socket of sockets) {
      const sr = this._getSocketRooms(socket, false);
      if (sr) sr.delete(name);
    }

    const count = set.size;

    this.rooms.delete(name);
    this.meta.delete(name);

    this.stats.roomsDeleted++;

    this._emitRoomEvent('room:clear', () => ({
      room: name,
      namespace: this.options.namespace,
      count,
      at: now()
    }));

    return count;
  }

  /**
   * Clear all rooms.
   *
   * @returns {number} number of rooms removed.
   */
  clearAll() {
    const count = this.rooms.size;

    for (const room of Array.from(this.rooms.keys())) {
      this.clear(room);
    }

    return count;
  }

  // ---------------------------------------------------------------------------
  // Core API: inspection
  // ---------------------------------------------------------------------------

  has(room, socket) {
    const set = this.rooms.get(normalizeRoom(room));
    return !!set && set.has(socket);
  }

  size(room) {
    const set = this.rooms.get(normalizeRoom(room));
    return set ? set.size : 0;
  }

  isEmpty(room) {
    return this.size(room) === 0;
  }

  members(room) {
    const set = this.rooms.get(normalizeRoom(room));
    return set ? Array.from(set) : [];
  }

  sockets(room) {
    return this.members(room);
  }

  allRooms() {
    return Array.from(this.rooms.keys());
  }

  roomsFor(socket) {
    const sr = this._getSocketRooms(socket, false);
    return sr ? Array.from(sr) : [];
  }

  roomMeta(room) {
    const name = normalizeRoom(room);
    const m = this.meta.get(name);
    return m ? { ...m, size: this.size(name) } : null;
  }

  snapshot({ includeMembers = false } = {}) {
    const rooms = {};

    for (const [room, set] of this.rooms) {
      rooms[room] = {
        size: set.size,
        meta: this.roomMeta(room)
      };

      if (includeMembers) {
        rooms[room].members = Array.from(set).map((socket) => ({
          id: socketId(socket),
          readyState: socket?.readyState ?? null
        }));
      }
    }

    return {
      namespace: this.options.namespace,
      rooms,
      roomCount: this.rooms.size,
      stats: { ...this.stats },
      at: now()
    };
  }

  metrics() {
    let members = 0;

    for (const set of this.rooms.values()) {
      members += set.size;
    }

    return {
      namespace: this.options.namespace,
      roomCount: this.rooms.size,
      membershipCount: members,
      ...this.stats
    };
  }

  // ---------------------------------------------------------------------------
  // Maintenance
  // ---------------------------------------------------------------------------

  /**
   * Remove sockets that look closed/unwritable.
   *
   * @returns {number} removed memberships.
   */
  pruneClosed() {
    let removed = 0;

    for (const [room, set] of Array.from(this.rooms.entries())) {
      for (const socket of Array.from(set)) {
        if (isSocketWritable(socket)) continue;

        set.delete(socket);

        const sr = this._getSocketRooms(socket, false);
        if (sr) sr.delete(room);

        removed++;
        this.stats.leaves++;
      }

      this._deleteRoomIfEmpty(room, set);
    }

    if (removed > 0) {
      this._emitRoomEvent('room:prune', () => ({
        namespace: this.options.namespace,
        removed,
        at: now()
      }));
    }

    return removed;
  }

  // ---------------------------------------------------------------------------
  // Broadcast
  // ---------------------------------------------------------------------------

  /**
   * Broadcast a raw message to a room.
   *
   * Backward-compatible:
   *   broadcast(room, message, senderSocket)
   *
   * Advanced:
   *   broadcast(room, message, senderSocket, {
   *     includeSender: false,
   *     except: socketOrIdOrArray,
   *     only: socketOrIdOrArray,
   *     skipClosedSockets: true,
   *     transform: (message, socket) => message
   *   })
   *
   * @returns {{ room:string, total:number, sent:number, skipped:number, errors:number, bytes:number }}
   */
  broadcast(room, message, senderSocket = null, options = {}) {
    const name = normalizeRoom(room);
    const set = this.rooms.get(name);

    const result = {
      room: name,
      namespace: this.options.namespace,
      total: set ? set.size : 0,
      sent: 0,
      skipped: 0,
      errors: 0,
      bytes: byteLength(message)
    };

    if (this.options.detailedBroadcastResult || options.detailed === true) {
      result.recipients = [];
      result.skippedIds = [];
      result.errorIds = [];
    }

    if (!set || set.size === 0) {
      return result;
    }

    const includeSender = options.includeSender === true;
    const skipClosedSockets =
      options.skipClosedSockets !== undefined
        ? options.skipClosedSockets === true
        : this.options.skipClosedSockets;

    const except = this._normalizeSocketSelector(options.except);
    const only = this._normalizeSocketSelector(options.only);

    const snapshot = Array.from(set);

    for (const socket of snapshot) {
      const id = socketId(socket);

      if (!includeSender && senderSocket && socket === senderSocket) {
        result.skipped++;
        if (result.skippedIds) result.skippedIds.push(id);
        continue;
      }

      if (except && this._selectorHas(except, socket, id)) {
        result.skipped++;
        if (result.skippedIds) result.skippedIds.push(id);
        continue;
      }

      if (only && !this._selectorHas(only, socket, id)) {
        result.skipped++;
        if (result.skippedIds) result.skippedIds.push(id);
        continue;
      }

      if (skipClosedSockets && !isSocketWritable(socket)) {
        result.skipped++;
        if (result.skippedIds) result.skippedIds.push(id);
        continue;
      }

      try {
        const out =
          typeof options.transform === 'function'
            ? options.transform(message, socket, { room: name, senderSocket })
            : message;

        socket.rawSend(out);

        result.sent++;
        if (result.recipients) result.recipients.push(id);
      } catch (error) {
        result.errors++;
        this.stats.broadcastErrors++;

        if (result.errorIds) result.errorIds.push(id);

        if (this.options.emitErrors) {
          this._emitRoomEvent('room:error', () => ({
            room: name,
            namespace: this.options.namespace,
            socket,
            socketId: id,
            error,
            at: now()
          }));
        }
      }
    }

    const ts = now();
    const m = this.meta.get(name);
    if (m) {
      m.updatedAt = ts;
      m.lastBroadcastAt = ts;
      m.broadcasts++;
    }

    this.stats.broadcasts++;
    this.stats.broadcastRecipients += result.sent;
    this.stats.broadcastSkipped += result.skipped;

    this._emitRoomEvent('room:broadcast', () => ({
      ...result,
      senderSocket,
      senderSocketId: socketId(senderSocket),
      at: ts
    }));

    return result;
  }

  _normalizeSocketSelector(input) {
    if (input == null) return null;

    const arr = Array.isArray(input) || input instanceof Set
      ? Array.from(input)
      : [input];

    if (arr.length === 0) return null;

    const sockets = new Set();
    const ids = new Set();

    for (const item of arr) {
      if (!item) continue;

      if (typeof item === 'string') {
        ids.add(item);
        continue;
      }

      sockets.add(item);

      const id = socketId(item);
      if (id) ids.add(id);
    }

    return { sockets, ids };
  }

  _selectorHas(selector, socket, id) {
    if (!selector) return false;
    if (selector.sockets.has(socket)) return true;
    if (id && selector.ids.has(id)) return true;
    return false;
  }
}
