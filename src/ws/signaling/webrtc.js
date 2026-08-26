'use strict';

// src/ws/signaling/webrtc.js

import { EventEmitter } from 'node:events';
import { randomUUID, createHash } from 'node:crypto';

const DEFAULT_MAX_SDP_BYTES = 256 * 1024;
const DEFAULT_MAX_CANDIDATE_BYTES = 24 * 1024;
const DEFAULT_MAX_META_BYTES = 32 * 1024;
const DEFAULT_MAX_ROOM_BYTES = 160;
const DEFAULT_MAX_PEER_BYTES = 128;

const DEFAULT_CLEANUP_INTERVAL_MS = 30_000;
const DEFAULT_STALE_PEER_MS = 2 * 60_000;
const DEFAULT_SIGNAL_RATE_WINDOW_MS = 1_000;

export const RTC_TOPOLOGIES = Object.freeze({
  MESH: 'mesh',
  SFU: 'sfu',
  MCU: 'mcu',
  RELAY: 'relay'
});

const TOPOLOGIES = new Set(Object.values(RTC_TOPOLOGIES));

export const RTC_EVENTS = Object.freeze({
  // Client -> server
  JOIN: 'rtc:join',
  LEAVE: 'rtc:leave',

  OFFER: 'rtc:offer',
  ANSWER: 'rtc:answer',
  ICE: 'rtc:ice',

  BYE: 'rtc:bye',
  RENEGOTIATE: 'rtc:renegotiate',

  HEARTBEAT: 'rtc:heartbeat',
  STATS: 'rtc:stats',
  ROOM_STATE: 'rtc:room-state',

  SCREEN_START: 'rtc:screen:start',
  SCREEN_STOP: 'rtc:screen:stop',

  FILE_OFFER: 'rtc:file:offer',
  FILE_ACCEPT: 'rtc:file:accept',
  FILE_REJECT: 'rtc:file:reject',
  FILE_COMPLETE: 'rtc:file:complete',

  TRANSPORT_HINT: 'rtc:transport:hint',
  QUALITY: 'rtc:quality',

  // Server -> client
  JOINED: 'rtc:joined',
  PEERS: 'rtc:peers',
  PEER_JOINED: 'rtc:peer-joined',
  PEER_LEFT: 'rtc:peer-left',
  SESSION_EXPIRED: 'rtc:session-expired',
  ERROR: 'rtc:error'
});

/**
 * Backward compatibility for older drafts / clients.
 * Canonical server events remain rtc:*.
 */
export const RTC_EVENT_ALIASES = Object.freeze({
  '__rtc:join': RTC_EVENTS.JOIN,
  '__rtc:leave': RTC_EVENTS.LEAVE,
  '__rtc:offer': RTC_EVENTS.OFFER,
  '__rtc:answer': RTC_EVENTS.ANSWER,
  '__rtc:ice': RTC_EVENTS.ICE,
  '__rtc:candidate': RTC_EVENTS.ICE,
  '__rtc:bye': RTC_EVENTS.BYE,
  '__rtc:renegotiate': RTC_EVENTS.RENEGOTIATE,
  '__rtc:relay': RTC_EVENTS.TRANSPORT_HINT,
  '__rtc:stats': RTC_EVENTS.STATS,
  '__rtc:room-state': RTC_EVENTS.ROOM_STATE
});

export const RTC_LEGACY_EVENTS = RTC_EVENT_ALIASES;

export const RTC_RESERVED_EVENTS = Object.freeze([
  ...Object.values(RTC_EVENTS),
  ...Object.keys(RTC_EVENT_ALIASES)
]);

function now() {
  return Date.now();
}

function canonicalEvent(event) {
  return RTC_EVENT_ALIASES[event] || event;
}

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);

  try {
    return Buffer.byteLength(JSON.stringify(value));
  } catch {
    return Buffer.byteLength(String(value));
  }
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function normalizeNamespace(nsp) {
  let value = String(nsp || '/').trim();
  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;
  if (value.length > 1 && value.endsWith('/')) value = value.slice(0, -1);
  return value;
}

function normalizeRoom(room, maxBytes = DEFAULT_MAX_ROOM_BYTES) {
  const value = String(room ?? '').trim();

  if (!value) {
    return { ok: false, code: 'ROOM_REQUIRED', message: 'room is required' };
  }

  if (byteLength(value) > maxBytes) {
    return { ok: false, code: 'ROOM_TOO_LARGE', message: `room exceeds ${maxBytes} bytes` };
  }

  return { ok: true, value };
}

function normalizePeerId(peerId, maxBytes = DEFAULT_MAX_PEER_BYTES) {
  const value = String(peerId ?? '').trim();

  if (!value) {
    return { ok: false, code: 'PEER_ID_REQUIRED', message: 'peerId is required' };
  }

  if (byteLength(value) > maxBytes) {
    return { ok: false, code: 'PEER_ID_TOO_LARGE', message: `peerId exceeds ${maxBytes} bytes` };
  }

  // Keep IDs URL-safe-ish but not too restrictive.
  if (!/^[A-Za-z0-9._:@-]+$/.test(value)) {
    return { ok: false, code: 'BAD_PEER_ID', message: 'peerId contains unsupported characters' };
  }

  return { ok: true, value };
}

function rtcRoomKey(room) {
  return `__rtc__:${room}`;
}

function sessionKey(nspName, room) {
  return `${normalizeNamespace(nspName)}::${room}`;
}

function socketId(socket) {
  if (!socket) return null;
  return socket.id ?? socket.sid ?? null;
}

function hashId(input) {
  return createHash('sha256').update(String(input)).digest('hex').slice(0, 16);
}

function ackSafe(ack, payload) {
  if (typeof ack !== 'function') return;

  try {
    ack(payload);
  } catch {
    // Never crash signaling hot path because userland ack throws.
  }
}

function systemEmit(socket, event, payload, ack) {
  if (!socket) return false;

  if (typeof socket.systemEmit === 'function') {
    socket.systemEmit(event, payload, ack);
    return true;
  }

  if (typeof socket.rawSend === 'function') {
    socket.rawSend(JSON.stringify([event, payload]));
    return true;
  }

  if (typeof socket.emit === 'function') {
    socket.emit(event, payload, ack);
    return true;
  }

  return false;
}

function comparePeerIds(a, b) {
  return String(a).localeCompare(String(b));
}

function deterministicRole(selfPeerId, otherPeerId) {
  const cmp = comparePeerIds(selfPeerId, otherPeerId);

  return {
    /**
     * Perfect-negotiation style role.
     * The lexicographically greater peer is polite.
     */
    polite: cmp > 0,

    /**
     * Deterministic offerer.
     * The lexicographically smaller peer should create the initial offer.
     */
    shouldOffer: cmp < 0
  };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function clonePublicMeta(meta) {
  if (meta == null) return null;

  if (typeof meta !== 'object') return meta;

  try {
    return JSON.parse(JSON.stringify(meta));
  } catch {
    return null;
  }
}

function ensureArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function makeRateBucket() {
  return { start: now(), count: 0 };
}

function normalizeSignalPayload(event, payload) {
  const out = {
    room: payload?.room,
    to: payload?.to,
    from: payload?.from,
    traceId: payload?.traceId || randomUUID(),
    meta: payload?.meta ?? null
  };

  if (event === RTC_EVENTS.OFFER || event === RTC_EVENTS.ANSWER) {
    out.description = payload?.description ?? payload?.sdp ?? null;
    out.sdp = payload?.sdp ?? payload?.description ?? null;
  }

  if (event === RTC_EVENTS.ICE) {
    out.candidate = payload?.candidate ?? null;
  }

  if (event === RTC_EVENTS.BYE) {
    out.reason = payload?.reason || 'bye';
  }

  if (event === RTC_EVENTS.RENEGOTIATE) {
    out.reason = payload?.reason || 'renegotiate';
  }

  if (
    event === RTC_EVENTS.SCREEN_START ||
    event === RTC_EVENTS.SCREEN_STOP ||
    event === RTC_EVENTS.FILE_OFFER ||
    event === RTC_EVENTS.FILE_ACCEPT ||
    event === RTC_EVENTS.FILE_REJECT ||
    event === RTC_EVENTS.FILE_COMPLETE ||
    event === RTC_EVENTS.TRANSPORT_HINT ||
    event === RTC_EVENTS.QUALITY
  ) {
    out.data = payload?.data ?? payload ?? null;
  }

  return out;
}

/**
 * WebRTCSignalingHub
 * ---------------------------------------------------------------------------
 * Production-grade WebRTC control-plane for RawNode:
 *
 * - Mesh-first signaling: offer / answer / ICE / renegotiation
 * - SFU / MCU / relay topology contracts without forcing implementation here
 * - Deterministic negotiation role hints to prevent glare
 * - Session snapshots and metrics
 * - Join/leave lifecycle observability
 * - Rate limiting for join/signaling/ICE
 * - Payload size guards for SDP, ICE candidates, metadata
 * - Optional async authorization hooks
 * - Optional cluster/directory adapter hooks
 * - Optional ICE server resolver
 *
 * Transport model:
 * - WebSocket remains the reliable control-plane.
 * - Browser WebRTC remains the data/media plane.
 * - TURN/SFU/MCU are integration points, not hard dependencies.
 */
export class WebRTCSignalingHub extends EventEmitter {
  constructor(options = {}) {
    super();

    const rate = options.rateLimit || {};

    this.options = {
      enabled: options.enabled !== false,

      topology: TOPOLOGIES.has(options.topology) ? options.topology : 'mesh',
      maxPeers: parsePositiveInt(options.maxPeers ?? options.maxPeersPerRoom, 24),
      maxRoomsPerSocket: parsePositiveInt(options.maxRoomsPerSocket, 8),

      allowClientPeerId: options.allowClientPeerId !== false,
      peerIdConflict: options.peerIdConflict || 'reject', // reject | suffix

      maxRoomBytes: parsePositiveInt(options.maxRoomBytes, DEFAULT_MAX_ROOM_BYTES),
      maxPeerIdBytes: parsePositiveInt(options.maxPeerIdBytes, DEFAULT_MAX_PEER_BYTES),
      maxMetaBytes: parsePositiveInt(options.maxMetaBytes, DEFAULT_MAX_META_BYTES),
      maxSdpBytes: parsePositiveInt(options.maxSdpBytes, DEFAULT_MAX_SDP_BYTES),
      maxCandidateBytes: parsePositiveInt(options.maxCandidateBytes, DEFAULT_MAX_CANDIDATE_BYTES),

      cleanupIntervalMs: parsePositiveInt(options.cleanupIntervalMs, DEFAULT_CLEANUP_INTERVAL_MS),
      stalePeerMs: parsePositiveInt(options.stalePeerMs, DEFAULT_STALE_PEER_MS),

      /**
       * ICE servers can be:
       * - array
       * - async function(ctx) => array
       */
      iceServers: options.iceServers || options.ice?.servers || [],

      /**
       * Optional topology descriptor provider:
       *   topologyProvider(ctx) => { mode, sfu?, mcu?, relay?, ... }
       */
      topologyProvider: typeof options.topologyProvider === 'function'
        ? options.topologyProvider
        : null,

      /**
       * Optional async authorization/policy hook:
       *   authorize(ctx) => true | false | { ok, code, message }
       */
      authorize: typeof options.authorize === 'function' ? options.authorize : null,

      /**
       * Optional enterprise hooks:
       *   hooks: {
       *     join?, leave?, signal?, error?, stats?, heartbeat?
       *   }
       */
      hooks: options.hooks && typeof options.hooks === 'object' ? options.hooks : {},

      /**
       * Optional cluster/directory adapter:
       * {
       *   registerPeer?(ctx)
       *   unregisterPeer?(ctx)
       *   findPeer?(ctx) => { socketId, nodeId, peerId }
       *   direct?(ctx) => boolean|Promise<boolean>
       * }
       */
      directory: options.directory || options.cluster || null,

      rateLimit: {
        windowMs: parsePositiveInt(rate.windowMs, DEFAULT_SIGNAL_RATE_WINDOW_MS),
        join: parsePositiveInt(rate.join, 10),
        signal: parsePositiveInt(rate.signal, 120),
        ice: parsePositiveInt(rate.ice, 240),
        heartbeat: parsePositiveInt(rate.heartbeat, 60),
        stats: parsePositiveInt(rate.stats, 30)
      },

      observable: options.observable !== false,
      debug: options.debug === true,

      ...options
    };

    this.serverId = options.serverId || randomUUID();

    /**
     * nsp.name -> room -> session
     */
    this.sessions = new Map();

    /**
     * socket -> {
     *   joined: Map<`${nsp}::${room}`, peerId>,
     *   rates: Map<rateKey, bucket>
     * }
     */
    this.socketState = new WeakMap();

    this.stats = {
      sessionsCreated: 0,
      sessionsDeleted: 0,
      joins: 0,
      duplicateJoins: 0,
      leaves: 0,
      disconnects: 0,

      offers: 0,
      answers: 0,
      ice: 0,
      bye: 0,
      renegotiate: 0,

      screenEvents: 0,
      fileEvents: 0,
      transportHints: 0,
      qualityEvents: 0,

      heartbeats: 0,
      statsUpdates: 0,

      deliveredLocal: 0,
      deliveredCluster: 0,
      deliveryFailures: 0,

      denied: 0,
      rateLimited: 0,
      validationErrors: 0,
      errors: 0
    };

    this._middlewares = [];
    this._signalMiddlewares = [];

    this._cleanupTimer = setInterval(() => {
      try {
        this.pruneStale();
      } catch (error) {
        this._internalError(error);
      }
    }, this.options.cleanupIntervalMs);

    this._cleanupTimer.unref?.();

    this.setMaxListeners(
      Number.isFinite(options.maxListeners)
        ? options.maxListeners
        : 0
    );
  }

  // ---------------------------------------------------------------------------
  // Plugin API
  // ---------------------------------------------------------------------------

  register(io) {
    this.io = io;

    if (typeof io.reserveEvents === 'function') {
      io.reserveEvents(RTC_RESERVED_EVENTS, { inbound: true, outbound: true });
    }

    /**
     * Convenience surface:
     *   app.resolve('ws').io.rtc
     */
    try {
      io.rtc = this;
    } catch {}

    this._emit('hub:registered', {
      serverId: this.serverId,
      topology: this.options.topology
    });

    return this;
  }

  onNamespace(ns) {
    this._emit('namespace:ready', {
      nsp: ns?.name || null,
      at: now()
    });
  }

  onSocket({ nsp, socket }) {
    this._state(socket);

    this._emit('socket:ready', {
      nsp: nsp?.name || null,
      socketId: socketId(socket),
      at: now()
    });
  }

  onReserved(ctx) {
    if (!this.options.enabled) return false;

    const event = canonicalEvent(ctx.event);

    if (!Object.values(RTC_EVENTS).includes(event)) {
      return false;
    }

    /**
     * RealtimeIO currently treats plugin.onReserved() synchronously.
     * So we return true immediately and run async handling safely.
     */
    void this._handleReserved({ ...ctx, event });

    return true;
  }

  onDisconnect({ nsp, socket }) {
    this.stats.disconnects++;

    const st = this.socketState.get(socket);
    if (st && st.joined && st.joined.size > 0) {
      for (const [key] of Array.from(st.joined.entries())) {
        const [nspName, room] = this._splitSessionKey(key);
        this._leaveByKey(nspName, room, socket, {
          reason: 'disconnect',
          notify: true,
          publish: true
        });
      }
      return;
    }

    /**
     * Compatibility fallback:
     * In case socketState was not initialized, scan local sessions.
     */
    const nspName = nsp?.name || '/';
    const nsSessions = this.sessions.get(nspName);
    if (!nsSessions) return;

    for (const [room, sess] of Array.from(nsSessions.entries())) {
      for (const [, peer] of Array.from(sess.peers.entries())) {
        if (peer.socketId === socket.id) {
          this._leaveByKey(nspName, room, socket, {
            reason: 'disconnect',
            notify: true,
            publish: true
          });
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Public fluent API
  // ---------------------------------------------------------------------------

  use(fn) {
    if (typeof fn === 'function') this._middlewares.push(fn);
    return this;
  }

  useSignal(fn) {
    if (typeof fn === 'function') this._signalMiddlewares.push(fn);
    return this;
  }

  configure(options = {}) {
    Object.assign(this.options, options || {});

    if (options.rateLimit && typeof options.rateLimit === 'object') {
      Object.assign(this.options.rateLimit, options.rateLimit);
    }

    return this;
  }

  close() {
    clearInterval(this._cleanupTimer);
    this._cleanupTimer = null;

    this.sessions.clear();

    this._middlewares.length = 0;
    this._signalMiddlewares.length = 0;

    this._emit('hub:closed', {
      serverId: this.serverId,
      at: now()
    });
  }

  metrics() {
    let rooms = 0;
    let peers = 0;

    for (const nsSessions of this.sessions.values()) {
      rooms += nsSessions.size;
      for (const sess of nsSessions.values()) {
        peers += sess.peers.size;
      }
    }

    return {
      serverId: this.serverId,
      topology: this.options.topology,
      namespaces: this.sessions.size,
      rooms,
      peers,
      ...this.stats
    };
  }

  snapshot({ includePeers = true } = {}) {
    const namespaces = {};

    for (const [nspName, nsSessions] of this.sessions.entries()) {
      namespaces[nspName] = {};

      for (const [room, sess] of nsSessions.entries()) {
        namespaces[nspName][room] = this._publicSession(sess, includePeers);
      }
    }

    return {
      serverId: this.serverId,
      topology: this.options.topology,
      namespaces,
      metrics: this.metrics(),
      at: now()
    };
  }

  getSession(nspName, room) {
    const nsSessions = this.sessions.get(normalizeNamespace(nspName));
    return nsSessions?.get(String(room)) || null;
  }

  pruneStale() {
    const ts = now();
    let removed = 0;

    for (const [nspName, nsSessions] of Array.from(this.sessions.entries())) {
      for (const [room, sess] of Array.from(nsSessions.entries())) {
        for (const [peerId, peer] of Array.from(sess.peers.entries())) {
          if (ts - peer.lastSeenAt <= this.options.stalePeerMs) continue;

          sess.peers.delete(peerId);
          sess.meta.delete(peerId);
          sess.capabilities.delete(peerId);

          removed++;

          this._emit('peer:stale', {
            nsp: nspName,
            room,
            peerId,
            socketId: peer.socketId,
            at: ts
          });
        }

        if (sess.peers.size === 0) {
          nsSessions.delete(room);
          this.stats.sessionsDeleted++;
        }
      }

      if (nsSessions.size === 0) {
        this.sessions.delete(nspName);
      }
    }

    if (removed > 0) {
      this._emit('stale:pruned', { removed, at: ts });
    }

    return removed;
  }

  // ---------------------------------------------------------------------------
  // Reserved event handler
  // ---------------------------------------------------------------------------

  async _handleReserved({ nsp, socket, event, data, ack }) {
    try {
      if (!nsp || !socket) {
        return this._ackError(socket, ack, 'BAD_CONTEXT', 'missing namespace or socket');
      }

      switch (event) {
        case RTC_EVENTS.JOIN:
          return await this._join(nsp, socket, data, ack);

        case RTC_EVENTS.LEAVE:
          return await this._leave(nsp, socket, data, ack);

        case RTC_EVENTS.HEARTBEAT:
          return await this._heartbeat(nsp, socket, data, ack);

        case RTC_EVENTS.STATS:
          return await this._stats(nsp, socket, data, ack);

        case RTC_EVENTS.ROOM_STATE:
          return await this._roomState(nsp, socket, data, ack);

        case RTC_EVENTS.BYE:
          return await this._bye(nsp, socket, data, ack);

        case RTC_EVENTS.OFFER:
        case RTC_EVENTS.ANSWER:
        case RTC_EVENTS.ICE:
        case RTC_EVENTS.RENEGOTIATE:
        case RTC_EVENTS.SCREEN_START:
        case RTC_EVENTS.SCREEN_STOP:
        case RTC_EVENTS.FILE_OFFER:
        case RTC_EVENTS.FILE_ACCEPT:
        case RTC_EVENTS.FILE_REJECT:
        case RTC_EVENTS.FILE_COMPLETE:
        case RTC_EVENTS.TRANSPORT_HINT:
        case RTC_EVENTS.QUALITY:
          return await this._routeSignal(nsp, socket, event, data, ack);

        default:
          return this._ackError(socket, ack, 'UNKNOWN_RTC_EVENT', `unknown rtc event: ${event}`);
      }
    } catch (error) {
      this._internalError(error);
      return this._ackError(socket, ack, 'RTC_INTERNAL_ERROR', error?.message || 'rtc internal error');
    }
  }

  // ---------------------------------------------------------------------------
  // Join / leave
  // ---------------------------------------------------------------------------

  async _join(nsp, socket, payload = {}, ack) {
    if (!this._rateLimit(socket, 'join', this.options.rateLimit.join)) {
      return this._rateLimitError(socket, ack, 'join');
    }

    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const room = roomCheck.value;
    const nspName = normalizeNamespace(nsp.name);
    const key = sessionKey(nspName, room);

    const state = this._state(socket);

    if (state.joined.size >= this.options.maxRoomsPerSocket && !state.joined.has(key)) {
      return this._ackError(socket, ack, 'MAX_RTC_ROOMS', `socket exceeded max RTC rooms (${this.options.maxRoomsPerSocket})`);
    }

    const requestedPeerId = this.options.allowClientPeerId && payload?.peerId
      ? payload.peerId
      : socket.id;

    const peerCheck = normalizePeerId(requestedPeerId, this.options.maxPeerIdBytes);
    if (!peerCheck.ok) return this._ackError(socket, ack, peerCheck.code, peerCheck.message);

    let peerId = peerCheck.value;

    if (byteLength(payload?.meta) > this.options.maxMetaBytes) {
      return this._ackError(socket, ack, 'META_TOO_LARGE', `meta exceeds ${this.options.maxMetaBytes} bytes`);
    }

    if (byteLength(payload?.capabilities) > this.options.maxMetaBytes) {
      return this._ackError(socket, ack, 'CAPABILITIES_TOO_LARGE', `capabilities exceeds ${this.options.maxMetaBytes} bytes`);
    }

    const sess = this._getOrCreateSession(nspName, room, payload);

    if (sess.peers.size >= this.options.maxPeers && !sess.peers.has(peerId)) {
      return this._ackError(socket, ack, 'ROOM_FULL', `RTC room is full (${this.options.maxPeers})`);
    }

    if (sess.peers.has(peerId) && sess.peers.get(peerId).socketId !== socket.id) {
      if (this.options.peerIdConflict === 'suffix') {
        peerId = `${peerId}:${hashId(`${socket.id}:${now()}`)}`;
      } else {
        return this._ackError(socket, ack, 'PEER_ID_TAKEN', `peerId "${peerId}" is already in use`, { peerId });
      }
    }

    const auth = await this._authorize('join', {
      nsp,
      socket,
      room,
      peerId,
      payload,
      session: sess
    });

    if (!auth.ok) {
      return this._ackError(socket, ack, auth.code || 'JOIN_DENIED', auth.message || 'join denied');
    }

    await this._runMiddlewares('join', {
      nsp,
      socket,
      room,
      peerId,
      payload,
      session: sess
    });

    const existingPeer = sess.peers.get(peerId);
    const duplicate = existingPeer && existingPeer.socketId === socket.id;

    if (duplicate) {
      this.stats.duplicateJoins++;

      const response = await this._joinResponse(nsp, socket, sess, peerId, room);
      ackSafe(ack, { ok: true, duplicate: true, ...response });
      return;
    }

    const rtcRoom = rtcRoomKey(room);

    socket.join(rtcRoom);

    const ts = now();
    const meta = clonePublicMeta(payload?.meta ?? null);
    const capabilities = clonePublicMeta(payload?.capabilities ?? null);

    const peer = {
      peerId,
      socketId: socket.id,
      nodeId: this.serverId,
      joinedAt: ts,
      lastSeenAt: ts,
      meta,
      capabilities,
      roles: payload?.roles || ['publisher', 'subscriber'],
      stats: null
    };

    sess.peers.set(peerId, peer);
    sess.meta.set(peerId, meta);
    sess.capabilities.set(peerId, capabilities);
    sess.updatedAt = ts;
    sess.version++;

    state.joined.set(key, peerId);

    socket.data = socket.data || {};
    socket.data.rtc = socket.data.rtc || {};
    socket.data.rtc.peerId = peerId;
    socket.data.rtc.rooms = socket.data.rtc.rooms || {};
    socket.data.rtc.rooms[key] = { nsp: nspName, room, peerId, sessionId: sess.sessionId };

    /**
     * Help RedisPresenceAdapter / custom meta extractors expose RTC info.
     */
    socket.data.presence = {
      ...(socket.data.presence || {}),
      rtcPeerId: peerId,
      rtcRooms: Object.values(socket.data.rtc.rooms)
    };

    await this._directoryRegister({
      nsp: nspName,
      room,
      rtcRoom,
      peerId,
      socketId: socket.id,
      nodeId: this.serverId,
      meta,
      capabilities,
      sessionId: sess.sessionId
    });

    this.stats.joins++;

    const response = await this._joinResponse(nsp, socket, sess, peerId, room);

    ackSafe(ack, { ok: true, ...response });

    systemEmit(socket, RTC_EVENTS.JOINED, {
      ok: true,
      ...response
    });

    socket.to(rtcRoom).emit(RTC_EVENTS.PEER_JOINED, {
      room,
      sessionId: sess.sessionId,
      peerId,
      meta,
      capabilities,
      topology: sess.topology,
      at: ts
    });

    this._emit('peer:joined', {
      nsp: nspName,
      room,
      sessionId: sess.sessionId,
      peerId,
      socketId: socket.id,
      meta,
      capabilities,
      at: ts
    });

    await this._hook('join', {
      nsp,
      socket,
      room,
      session: sess,
      peer
    });
  }

  async _leave(nsp, socket, payload = {}, ack) {
    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const left = await this._leaveByKey(nsp.name, roomCheck.value, socket, {
      reason: payload?.reason || 'leave',
      notify: true,
      publish: true
    });

    ackSafe(ack, { ok: true, room: roomCheck.value, left });
  }

  async _bye(nsp, socket, payload = {}, ack) {
    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const room = roomCheck.value;
    const nspName = normalizeNamespace(nsp.name);
    const sess = this.getSession(nspName, room);

    if (!sess) {
      ackSafe(ack, { ok: true, room, delivered: false });
      return;
    }

    const peerId = this._peerForSocket(nspName, room, socket);
    if (!peerId) return this._ackError(socket, ack, 'NOT_JOINED', 'socket is not joined to this RTC room');

    const packet = {
      room,
      from: peerId,
      to: payload?.to || null,
      reason: payload?.reason || 'bye',
      traceId: payload?.traceId || randomUUID(),
      at: now()
    };

    if (payload?.to) {
      await this._deliverToPeer(nsp, sess, payload.to, RTC_EVENTS.BYE, packet);
    } else {
      socket.to(rtcRoomKey(room)).emit(RTC_EVENTS.BYE, packet);
    }

    this.stats.bye++;

    ackSafe(ack, { ok: true, room, peerId });

    if (payload?.leave !== false) {
      await this._leaveByKey(nspName, room, socket, {
        reason: packet.reason,
        notify: true,
        publish: true
      });
    }
  }

  async _leaveByKey(nspNameInput, roomInput, socket, options = {}) {
    const nspName = normalizeNamespace(nspNameInput);
    const room = String(roomInput);
    const key = sessionKey(nspName, room);
    const peerId = this._peerForSocket(nspName, room, socket);

    if (!peerId) return false;

    const nsSessions = this.sessions.get(nspName);
    const sess = nsSessions?.get(room);
    if (!sess) return false;

    const peer = sess.peers.get(peerId);

    sess.peers.delete(peerId);
    sess.meta.delete(peerId);
    sess.capabilities.delete(peerId);
    sess.updatedAt = now();
    sess.version++;

    const state = this.socketState.get(socket);
    if (state?.joined) state.joined.delete(key);

    try {
      socket.leave(rtcRoomKey(room));
    } catch {}

    try {
      if (socket.data?.rtc?.rooms) delete socket.data.rtc.rooms[key];
      if (socket.data?.presence?.rtcRooms) {
        socket.data.presence.rtcRooms = Object.values(socket.data.rtc?.rooms || {});
      }
    } catch {}

    await this._directoryUnregister({
      nsp: nspName,
      room,
      peerId,
      socketId: socket.id,
      nodeId: this.serverId,
      sessionId: sess.sessionId,
      reason: options.reason || 'leave'
    });

    if (options.notify !== false) {
      socket.to(rtcRoomKey(room)).emit(RTC_EVENTS.PEER_LEFT, {
        room,
        peerId,
        reason: options.reason || 'leave',
        sessionId: sess.sessionId,
        at: now()
      });
    }

    if (sess.peers.size === 0) {
      nsSessions.delete(room);
      this.stats.sessionsDeleted++;

      this._emit('session:empty', {
        nsp: nspName,
        room,
        sessionId: sess.sessionId,
        at: now()
      });
    }

    if (nsSessions && nsSessions.size === 0) {
      this.sessions.delete(nspName);
    }

    this.stats.leaves++;

    this._emit('peer:left', {
      nsp: nspName,
      room,
      sessionId: sess.sessionId,
      peerId,
      socketId: peer?.socketId || socket.id,
      reason: options.reason || 'leave',
      at: now()
    });

    await this._hook('leave', {
      nsp: nspName,
      room,
      session: sess,
      peer,
      reason: options.reason || 'leave'
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // Heartbeat / stats / state
  // ---------------------------------------------------------------------------

  async _heartbeat(nsp, socket, payload = {}, ack) {
    if (!this._rateLimit(socket, 'heartbeat', this.options.rateLimit.heartbeat)) {
      return this._rateLimitError(socket, ack, 'heartbeat');
    }

    const rooms = this._roomsForSocket(socket);
    const ts = now();

    for (const entry of rooms) {
      const sess = this.getSession(entry.nsp, entry.room);
      const peer = sess?.peers.get(entry.peerId);

      if (peer) {
        peer.lastSeenAt = ts;
        if (payload?.stats) peer.stats = payload.stats;
        sess.updatedAt = ts;
      }
    }

    this.stats.heartbeats++;

    const response = {
      ok: true,
      serverTime: ts,
      rooms: rooms.map((r) => ({
        nsp: r.nsp,
        room: r.room,
        peerId: r.peerId
      }))
    };

    ackSafe(ack, response);

    await this._hook('heartbeat', {
      nsp,
      socket,
      payload,
      rooms,
      at: ts
    });
  }

  async _stats(nsp, socket, payload = {}, ack) {
    if (!this._rateLimit(socket, 'stats', this.options.rateLimit.stats)) {
      return this._rateLimitError(socket, ack, 'stats');
    }

    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const nspName = normalizeNamespace(nsp.name);
    const room = roomCheck.value;
    const peerId = this._peerForSocket(nspName, room, socket);

    if (!peerId) return this._ackError(socket, ack, 'NOT_JOINED', 'socket is not joined to this RTC room');

    const sess = this.getSession(nspName, room);
    const peer = sess?.peers.get(peerId);

    if (peer) {
      peer.stats = payload?.stats ?? payload ?? null;
      peer.lastSeenAt = now();
      sess.updatedAt = now();
    }

    this.stats.statsUpdates++;

    ackSafe(ack, { ok: true, room, peerId });

    await this._hook('stats', {
      nsp,
      socket,
      room,
      peerId,
      stats: peer?.stats || null
    });
  }

  async _roomState(nsp, socket, payload = {}, ack) {
    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const nspName = normalizeNamespace(nsp.name);
    const room = roomCheck.value;
    const sess = this.getSession(nspName, room);

    if (!sess) {
      const empty = {
        ok: true,
        room,
        exists: false,
        peers: [],
        count: 0
      };
      ackSafe(ack, empty);
      return;
    }

    const response = {
      ok: true,
      exists: true,
      ...this._publicSession(sess, payload?.includePeers !== false)
    };

    ackSafe(ack, response);
  }

  // ---------------------------------------------------------------------------
  // Signal routing
  // ---------------------------------------------------------------------------

  async _routeSignal(nsp, socket, event, payload = {}, ack) {
    const rateKey = event === RTC_EVENTS.ICE ? 'ice' : 'signal';
    const rateLimit = event === RTC_EVENTS.ICE
      ? this.options.rateLimit.ice
      : this.options.rateLimit.signal;

    if (!this._rateLimit(socket, rateKey, rateLimit)) {
      return this._rateLimitError(socket, ack, rateKey);
    }

    const roomCheck = normalizeRoom(payload?.room, this.options.maxRoomBytes);
    if (!roomCheck.ok) return this._ackError(socket, ack, roomCheck.code, roomCheck.message);

    const room = roomCheck.value;
    const nspName = normalizeNamespace(nsp.name);
    const sess = this.getSession(nspName, room);

    if (!sess) {
      return this._ackError(socket, ack, 'NO_SESSION', `RTC session does not exist for room "${room}"`);
    }

    const fromPeerId = this._peerForSocket(nspName, room, socket);

    if (!fromPeerId) {
      return this._ackError(socket, ack, 'NOT_JOINED', 'socket is not joined to this RTC room');
    }

    if (payload?.from && String(payload.from) !== fromPeerId) {
      return this._ackError(socket, ack, 'BAD_FROM', 'payload.from does not match the joined peer');
    }

    const validation = this._validateSignal(event, payload);
    if (!validation.ok) {
      return this._ackError(socket, ack, validation.code, validation.message);
    }

    const auth = await this._authorize('signal', {
      nsp,
      socket,
      room,
      session: sess,
      event,
      payload,
      from: fromPeerId,
      to: payload?.to || null
    });

    if (!auth.ok) {
      return this._ackError(socket, ack, auth.code || 'SIGNAL_DENIED', auth.message || 'signal denied');
    }

    await this._runSignalMiddlewares({
      nsp,
      socket,
      room,
      session: sess,
      event,
      payload,
      from: fromPeerId,
      to: payload?.to || null
    });

    const packet = normalizeSignalPayload(event, payload);

    packet.room = room;
    packet.from = fromPeerId;
    packet.to = payload?.to ? String(payload.to) : null;
    packet.sessionId = sess.sessionId;
    packet.topology = sess.topology;
    packet.serverId = this.serverId;
    packet.seq = ++sess.seq;
    packet.at = now();

    this._incrementSignalStats(event);

    /**
     * Directed signal.
     * Offer/answer/ice/renegotiate require a target.
     */
    if (packet.to) {
      const result = await this._deliverToPeer(nsp, sess, packet.to, event, packet);

      if (!result.ok) {
        return this._ackError(socket, ack, result.code, result.message, result);
      }

      ackSafe(ack, {
        ok: true,
        room,
        from: fromPeerId,
        to: packet.to,
        event,
        seq: packet.seq,
        delivered: result.delivered
      });

      await this._hook('signal', {
        nsp,
        socket,
        room,
        session: sess,
        event,
        packet,
        delivered: result.delivered
      });

      return;
    }

    /**
     * Room-wide signal.
     * Only safe/declared room-wide events are allowed without `to`.
     */
    if (!this._eventCanBroadcast(event)) {
      return this._ackError(socket, ack, 'TO_REQUIRED', `${event} requires payload.to`);
    }

    socket.to(rtcRoomKey(room)).emit(event, packet);

    ackSafe(ack, {
      ok: true,
      room,
      from: fromPeerId,
      event,
      seq: packet.seq,
      delivered: 'room'
    });

    await this._hook('signal', {
      nsp,
      socket,
      room,
      session: sess,
      event,
      packet,
      delivered: 'room'
    });
  }

  async _deliverToPeer(nsp, sess, toPeerId, event, packet) {
    const targetPeerId = String(toPeerId);
    let target = sess.peers.get(targetPeerId);

    if (!target && this.options.directory && typeof this.options.directory.findPeer === 'function') {
      try {
        const found = await this.options.directory.findPeer({
          nsp: sess.nsp,
          room: sess.room,
          peerId: targetPeerId,
          sessionId: sess.sessionId
        });

        if (found) {
          target = {
            peerId: targetPeerId,
            socketId: found.socketId,
            nodeId: found.nodeId || null,
            meta: found.meta || null,
            capabilities: found.capabilities || null
          };
        }
      } catch (error) {
        this._internalError(error);
      }
    }

    if (!target) {
      this.stats.deliveryFailures++;
      return {
        ok: false,
        code: 'NO_TARGET',
        message: `target peer "${targetPeerId}" not found`
      };
    }

    const local = nsp?.sockets?.get?.(target.socketId);

    if (local) {
      systemEmit(local, event, packet);
      this.stats.deliveredLocal++;

      return {
        ok: true,
        delivered: 'local',
        socketId: target.socketId,
        nodeId: this.serverId
      };
    }

    const clusterResult = await this._deliverCluster({
      nsp: sess.nsp,
      room: sess.room,
      sessionId: sess.sessionId,
      peerId: targetPeerId,
      socketId: target.socketId,
      nodeId: target.nodeId,
      event,
      packet
    });

    if (clusterResult.ok) {
      this.stats.deliveredCluster++;
      return clusterResult;
    }

    this.stats.deliveryFailures++;

    return {
      ok: false,
      code: clusterResult.code || 'TARGET_NOT_LOCAL',
      message: clusterResult.message || 'target peer is not local and no cluster direct transport is configured'
    };
  }

  async _deliverCluster(ctx) {
    const adapter =
      this.options.directory ||
      this.io?.rtcDirectory ||
      this.io?.rtcAdapter ||
      this.io?.adapter ||
      null;

    if (!adapter || typeof adapter.direct !== 'function') {
      return {
        ok: false,
        code: 'CLUSTER_DIRECT_UNAVAILABLE'
      };
    }

    try {
      const result = await adapter.direct({
        nsp: ctx.nsp,
        room: ctx.room,
        sessionId: ctx.sessionId,
        peerId: ctx.peerId,
        socketId: ctx.socketId,
        nodeId: ctx.nodeId,
        event: ctx.event,
        packet: [ctx.event, ctx.packet],
        payload: ctx.packet
      });

      if (result === false) {
        return { ok: false, code: 'CLUSTER_DIRECT_REJECTED' };
      }

      return {
        ok: true,
        delivered: 'cluster',
        socketId: ctx.socketId,
        nodeId: ctx.nodeId || null
      };
    } catch (error) {
      this._internalError(error);

      return {
        ok: false,
        code: 'CLUSTER_DIRECT_ERROR',
        message: error?.message || 'cluster direct delivery failed'
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Session internals
  // ---------------------------------------------------------------------------

  _getOrCreateSession(nspNameInput, roomInput, payload = {}) {
    const nspName = normalizeNamespace(nspNameInput);
    const room = String(roomInput);

    if (!this.sessions.has(nspName)) this.sessions.set(nspName, new Map());

    const nsSessions = this.sessions.get(nspName);
    let sess = nsSessions.get(room);

    if (!sess) {
      const topology = this._resolveTopology(payload);

      sess = {
        sessionId: randomUUID(),
        nsp: nspName,
        room,
        rtcRoom: rtcRoomKey(room),
        topology,
        createdAt: now(),
        updatedAt: now(),
        version: 1,
        seq: 0,
        peers: new Map(),
        meta: new Map(),
        capabilities: new Map()
      };

      nsSessions.set(room, sess);
      this.stats.sessionsCreated++;

      this._emit('session:created', {
        nsp: nspName,
        room,
        sessionId: sess.sessionId,
        topology,
        at: sess.createdAt
      });
    }

    return sess;
  }

  _resolveTopology(payload = {}) {
    const requested = payload?.topology || payload?.mode || this.options.topology;
    return TOPOLOGIES.has(requested) ? requested : this.options.topology;
  }

  async _joinResponse(nsp, socket, sess, peerId, room) {
    const peers = [];

    // for (const [pid, peer] of sess.peers.entries()) {
    //   if (pid === peerId) continue;

    //   peers.push({
    //     peerId: pid,
    //     socketId: peer.socketId,
    //     meta: clonePublicMeta(peer.meta),
    //     capabilities: clonePublicMeta(peer.capabilities),
    //     joinedAt: peer.joinedAt,
    //     lastSeenAt: peer.lastSeenAt,
    //     ...deterministicRole(peerId, pid)
    //   });
    // }

    // const topology = await this._topologyDescriptor({
        for (const [pid, peer] of sess.peers.entries()) {
      if (pid === peerId) continue;

      peers.push({
        peerId: pid,
        socketId: peer.socketId,
        nodeId: peer.nodeId || this.serverId,
        remote: false,
        meta: clonePublicMeta(peer.meta),
        capabilities: clonePublicMeta(peer.capabilities),
        joinedAt: peer.joinedAt,
        lastSeenAt: peer.lastSeenAt,
        ...deterministicRole(peerId, pid)
      });
    }

    /**
     * Cluster peer discovery:
     * If a directory adapter exposes listPeers(), merge remote peers into the
     * join response so a newly joined local peer can negotiate with peers that
     * live on other RawNode workers/nodes.
     */
    const directory = this.options.directory || this.io?.rtcDirectory || this.io?.rtcAdapter || null;

    if (directory && typeof directory.listPeers === 'function') {
      try {
        const remotePeers = await directory.listPeers({
          nsp: sess.nsp,
          room,
          sessionId: sess.sessionId,
          exceptPeerId: peerId
        });

        const seen = new Set(peers.map((p) => p.peerId));

        for (const remote of remotePeers || []) {
          if (!remote || !remote.peerId || seen.has(remote.peerId)) continue;
          seen.add(remote.peerId);

          peers.push({
            peerId: remote.peerId,
            socketId: remote.socketId || null,
            nodeId: remote.nodeId || null,
            remote: remote.nodeId ? remote.nodeId !== this.serverId : true,
            meta: clonePublicMeta(remote.meta),
            capabilities: clonePublicMeta(remote.capabilities),
            joinedAt: remote.registeredAt || 0,
            lastSeenAt: remote.updatedAt || 0,
            ...deterministicRole(peerId, remote.peerId)
          });
        }
      } catch (error) {
        this._internalError(error);
      }
    }

    const topology = await this._topologyDescriptor({
      nsp,
      socket,
      room,
      session: sess,
      peerId,
      peers
    });

    const iceServers = await this._resolveIceServers({
      nsp,
      socket,
      room,
      session: sess,
      peerId
    });

    return {
      room,
      rtcRoom: sess.rtcRoom,
      peerId,
      sessionId: sess.sessionId,
      topology: sess.topology,
      topologyInfo: topology,
      iceServers,
      peers,
      limits: {
        maxPeers: this.options.maxPeers,
        maxRoomsPerSocket: this.options.maxRoomsPerSocket,
        maxSdpBytes: this.options.maxSdpBytes,
        maxCandidateBytes: this.options.maxCandidateBytes,
        rateLimitWindowMs: this.options.rateLimit.windowMs,
        signalPerWindow: this.options.rateLimit.signal,
        icePerWindow: this.options.rateLimit.ice
      },
      server: {
        id: this.serverId,
        time: now()
      }
    };
  }

  _publicSession(sess, includePeers = true) {
    const out = {
      nsp: sess.nsp,
      room: sess.room,
      rtcRoom: sess.rtcRoom,
      sessionId: sess.sessionId,
      topology: sess.topology,
      createdAt: sess.createdAt,
      updatedAt: sess.updatedAt,
      version: sess.version,
      seq: sess.seq,
      count: sess.peers.size
    };

    if (includePeers) {
      out.peers = Array.from(sess.peers.values()).map((peer) => ({
        peerId: peer.peerId,
        socketId: peer.socketId,
        nodeId: peer.nodeId,
        meta: clonePublicMeta(peer.meta),
        capabilities: clonePublicMeta(peer.capabilities),
        roles: peer.roles,
        joinedAt: peer.joinedAt,
        lastSeenAt: peer.lastSeenAt,
        stats: peer.stats || null
      }));
    }

    return out;
  }

  _peerForSocket(nspNameInput, roomInput, socket) {
    const nspName = normalizeNamespace(nspNameInput);
    const room = String(roomInput);
    const state = this.socketState.get(socket);
    const key = sessionKey(nspName, room);

    if (state?.joined?.has(key)) {
      return state.joined.get(key);
    }

    const sess = this.getSession(nspName, room);
    if (!sess) return null;

    for (const [peerId, peer] of sess.peers.entries()) {
      if (peer.socketId === socket.id) return peerId;
    }

    return null;
  }

  _roomsForSocket(socket) {
    const state = this.socketState.get(socket);
    if (!state?.joined) return [];

    const out = [];

    for (const [key, peerId] of state.joined.entries()) {
      const [nsp, room] = this._splitSessionKey(key);
      out.push({ nsp, room, peerId });
    }

    return out;
  }

  _splitSessionKey(key) {
    const idx = String(key).indexOf('::');
    if (idx === -1) return ['/', String(key)];
    return [String(key).slice(0, idx), String(key).slice(idx + 2)];
  }

  _state(socket) {
    let st = this.socketState.get(socket);

    if (!st) {
      st = {
        joined: new Map(),
        rates: new Map()
      };
      this.socketState.set(socket, st);
    }

    return st;
  }

  // ---------------------------------------------------------------------------
  // Validation / policy
  // ---------------------------------------------------------------------------

  _validateSignal(event, payload = {}) {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, code: 'BAD_PAYLOAD', message: 'payload must be an object' };
    }

    if (byteLength(payload?.meta) > this.options.maxMetaBytes) {
      return { ok: false, code: 'META_TOO_LARGE', message: `meta exceeds ${this.options.maxMetaBytes} bytes` };
    }

    if (event === RTC_EVENTS.OFFER || event === RTC_EVENTS.ANSWER) {
      const description = payload.description ?? payload.sdp;

      if (!description) {
        return { ok: false, code: 'DESCRIPTION_REQUIRED', message: `${event} requires description or sdp` };
      }

      if (byteLength(description) > this.options.maxSdpBytes) {
        return { ok: false, code: 'SDP_TOO_LARGE', message: `SDP exceeds ${this.options.maxSdpBytes} bytes` };
      }

      if (!payload.to) {
        return { ok: false, code: 'TO_REQUIRED', message: `${event} requires payload.to` };
      }
    }

    if (event === RTC_EVENTS.ICE) {
      if (!payload.candidate) {
        return { ok: false, code: 'CANDIDATE_REQUIRED', message: 'rtc:ice requires candidate' };
      }

      if (byteLength(payload.candidate) > this.options.maxCandidateBytes) {
        return { ok: false, code: 'CANDIDATE_TOO_LARGE', message: `candidate exceeds ${this.options.maxCandidateBytes} bytes` };
      }

      if (!payload.to) {
        return { ok: false, code: 'TO_REQUIRED', message: 'rtc:ice requires payload.to' };
      }
    }

    if (event === RTC_EVENTS.RENEGOTIATE && !payload.to) {
      return { ok: false, code: 'TO_REQUIRED', message: 'rtc:renegotiate requires payload.to' };
    }

    return { ok: true };
  }

  _eventCanBroadcast(event) {
    return (
      event === RTC_EVENTS.BYE ||
      event === RTC_EVENTS.SCREEN_START ||
      event === RTC_EVENTS.SCREEN_STOP ||
      event === RTC_EVENTS.FILE_OFFER ||
      event === RTC_EVENTS.FILE_COMPLETE ||
      event === RTC_EVENTS.TRANSPORT_HINT ||
      event === RTC_EVENTS.QUALITY
    );
  }

  async _authorize(kind, ctx) {
    if (!this.options.authorize) return { ok: true };

    try {
      const result = await this.options.authorize({ kind, ...ctx });

      if (result === false) {
        this.stats.denied++;
        return { ok: false, code: 'DENIED', message: 'authorization denied' };
      }

      if (result && typeof result === 'object' && result.ok === false) {
        this.stats.denied++;
        return {
          ok: false,
          code: result.code || 'DENIED',
          message: result.message || 'authorization denied'
        };
      }

      return { ok: true };
    } catch (error) {
      this.stats.denied++;
      return {
        ok: false,
        code: 'AUTHORIZATION_ERROR',
        message: error?.message || 'authorization error'
      };
    }
  }

  async _runMiddlewares(kind, ctx) {
    for (const fn of this._middlewares) {
      const result = await fn({ kind, ...ctx });

      if (result === false) {
        throw new Error(`RTC middleware denied ${kind}`);
      }

      if (result && typeof result === 'object' && result.ok === false) {
        throw new Error(result.message || `RTC middleware denied ${kind}`);
      }
    }
  }

  async _runSignalMiddlewares(ctx) {
    for (const fn of this._signalMiddlewares) {
      const result = await fn(ctx);

      if (result === false) {
        throw new Error(`RTC signal middleware denied ${ctx.event}`);
      }

      if (result && typeof result === 'object' && result.ok === false) {
        throw new Error(result.message || `RTC signal middleware denied ${ctx.event}`);
      }
    }
  }

  _rateLimit(socket, key, max) {
    if (!max || max <= 0) return true;

    const st = this._state(socket);
    const rateKey = String(key);
    const windowMs = this.options.rateLimit.windowMs;
    const ts = now();

    let bucket = st.rates.get(rateKey);

    if (!bucket || ts - bucket.start >= windowMs) {
      bucket = makeRateBucket();
      st.rates.set(rateKey, bucket);
    }

    bucket.count++;

    if (bucket.count > max) {
      this.stats.rateLimited++;
      return false;
    }

    return true;
  }

  _rateLimitError(socket, ack, kind) {
    return this._ackError(socket, ack, 'RTC_RATE_LIMITED', `RTC ${kind} rate limit exceeded`);
  }

  // ---------------------------------------------------------------------------
  // ICE / topology
  // ---------------------------------------------------------------------------

  async _resolveIceServers(ctx) {
    const input = this.options.iceServers;

    if (typeof input === 'function') {
      const out = await input(ctx);
      return ensureArray(out);
    }

    return ensureArray(input);
  }

  async _topologyDescriptor(ctx) {
    if (this.options.topologyProvider) {
      const result = await this.options.topologyProvider(ctx);
      if (result && typeof result === 'object') return result;
    }

    if (ctx.session.topology === 'mesh') {
      return {
        mode: 'mesh',
        serverTerminatesMedia: false,
        description: 'P2P mesh signaling; server is control-plane only.'
      };
    }

    if (ctx.session.topology === 'relay') {
      return {
        mode: 'relay',
        serverTerminatesMedia: false,
        description: 'TURN/relay-assisted topology contract.'
      };
    }

    if (ctx.session.topology === 'sfu') {
      return {
        mode: 'sfu',
        serverTerminatesMedia: true,
        description: 'SFU topology contract. Media node integration point.',
        mediaNode: this.options.sfu || null
      };
    }

    if (ctx.session.topology === 'mcu') {
      return {
        mode: 'mcu',
        serverTerminatesMedia: true,
        description: 'MCU topology contract. Mixer integration point.',
        mediaNode: this.options.mcu || null
      };
    }

    return { mode: ctx.session.topology };
  }

  // ---------------------------------------------------------------------------
  // Directory / cluster hooks
  // ---------------------------------------------------------------------------

  async _directoryRegister(ctx) {
    const dir = this.options.directory;
    if (!dir || typeof dir.registerPeer !== 'function') return;

    try {
      await dir.registerPeer(ctx);
    } catch (error) {
      this._internalError(error);
    }
  }

  async _directoryUnregister(ctx) {
    const dir = this.options.directory;
    if (!dir || typeof dir.unregisterPeer !== 'function') return;

    try {
      await dir.unregisterPeer(ctx);
    } catch (error) {
      this._internalError(error);
    }
  }

  // ---------------------------------------------------------------------------
  // Error / events / hooks
  // ---------------------------------------------------------------------------

  _ackError(socket, ack, code, message, extra = null) {
    this.stats.validationErrors++;

    const payload = {
      ok: false,
      code,
      message,
      ...(extra && typeof extra === 'object' ? { details: extra } : {})
    };

    ackSafe(ack, payload);

    if (socket) {
      systemEmit(socket, RTC_EVENTS.ERROR, {
        code,
        message,
        details: extra || null,
        at: now()
      });
    }

    this._emit('rtc:error', {
      code,
      message,
      details: extra || null,
      socketId: socketId(socket),
      at: now()
    });

    return false;
  }

  _internalError(error) {
    this.stats.errors++;

    this._emit('hub:error', {
      error,
      message: error?.message || String(error),
      at: now()
    });

    const hook = this.options.hooks?.error;
    if (typeof hook === 'function') {
      try {
        hook(error);
      } catch {}
    }
  }

  _emit(event, payload) {
    if (!this.options.observable) return;

    try {
      super.emit(event, payload);
      super.emit('*', event, payload);
    } catch {
      // Observability must never break signaling.
    }
  }

  async _hook(name, payload) {
    const fn = this.options.hooks?.[name];
    if (typeof fn !== 'function') return;

    try {
      await fn(payload);
    } catch (error) {
      this._internalError(error);
    }
  }

  _incrementSignalStats(event) {
    switch (event) {
      case RTC_EVENTS.OFFER:
        this.stats.offers++;
        break;
      case RTC_EVENTS.ANSWER:
        this.stats.answers++;
        break;
      case RTC_EVENTS.ICE:
        this.stats.ice++;
        break;
      case RTC_EVENTS.BYE:
        this.stats.bye++;
        break;
      case RTC_EVENTS.RENEGOTIATE:
        this.stats.renegotiate++;
        break;
      case RTC_EVENTS.SCREEN_START:
      case RTC_EVENTS.SCREEN_STOP:
        this.stats.screenEvents++;
        break;
      case RTC_EVENTS.FILE_OFFER:
      case RTC_EVENTS.FILE_ACCEPT:
      case RTC_EVENTS.FILE_REJECT:
      case RTC_EVENTS.FILE_COMPLETE:
        this.stats.fileEvents++;
        break;
      case RTC_EVENTS.TRANSPORT_HINT:
        this.stats.transportHints++;
        break;
      case RTC_EVENTS.QUALITY:
        this.stats.qualityEvents++;
        break;
    }
  }
}
