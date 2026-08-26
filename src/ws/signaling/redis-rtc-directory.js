'use strict';
// src/ws/signaling/redis-rtc-directory.js

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { createClient } from '#redis';

const RTC_PEER_JOINED = 'rtc:peer-joined';
const RTC_PEER_LEFT = 'rtc:peer-left';
const RTC_ERROR = 'rtc:error';

function now() {
  return Date.now();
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
  if (!value) throw new Error('[RedisRtcDirectoryAdapter] room is required');
  return value;
}

function normalizePeerId(peerId) {
  const value = String(peerId ?? '').trim();
  if (!value) throw new Error('[RedisRtcDirectoryAdapter] peerId is required');
  return value;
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

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function rtcRoomKey(room) {
  return `__rtc__:${room}`;
}

function socketId(socketOrId) {
  if (typeof socketOrId === 'string') return socketOrId;
  if (!socketOrId) return null;
  return socketOrId.id ?? socketOrId.sid ?? null;
}

function asPacket(event, payload) {
  return JSON.stringify([event, payload]);
}

/**
 * RedisRtcDirectoryAdapter
 * ---------------------------------------------------------------------------
 * Dedicated distributed directory for WebRTC signaling.
 *
 * Responsibilities:
 * - registerPeer(ctx)
 * - findPeer(ctx)
 * - unregisterPeer(ctx)
 * - direct(ctx)
 * - listPeers(ctx)          // optional but important for cluster peer discovery
 *
 * This adapter does NOT terminate WebRTC media. It only makes the signaling
 * control-plane cluster-aware.
 *
 * Redis data model:
 *
 *   rawnode:ws:rtc:nodes
 *     Set<nodeId>
 *
 *   rawnode:ws:rtc:node:<node64>:heartbeat
 *     String "1" with EX ttl
 *
 *   rawnode:ws:rtc:node:<node64>:peers
 *     Set<token>
 *
 *   rawnode:ws:rtc:room:<nsp64>:<room64>:peers
 *     Set<token>
 *
 *   rawnode:ws:rtc:socket:<node64>:<socket64>:peers
 *     Set<token>
 *
 *   rawnode:ws:rtc:peer:<token>
 *     Hash metadata for one RTC peer.
 *
 * Pub/Sub:
 *
 *   rawnode:ws:rtc:direct
 *     Direct signal delivery to a target node/socket.
 *
 *   rawnode:ws:rtc:events
 *     Aggregate peer join/leave events so other nodes can notify local sockets.
 */
export class RedisRtcDirectoryAdapter extends EventEmitter {
  constructor(redisOptions = {}, options = {}) {
    super();

    this.redisOptions = redisOptions || {};

    this.options = {
      prefix: normalizePrefix(options.prefix || 'rawnode:'),
      nodeId: options.nodeId || process.env.NODE_ID || randomUUID(),

      /**
       * Peer hash TTL is refreshed on registerPeer().
       * Node heartbeat TTL is refreshed by heartbeat.
       */
      peerTtlMs: toPositiveInt(options.peerTtlMs, 120_000),
      nodeTtlMs: toPositiveInt(options.nodeTtlMs, 30_000),
      heartbeatMs: toPositiveInt(options.heartbeatMs, 10_000),
      cleanupIntervalMs: toPositiveInt(options.cleanupIntervalMs, 30_000),

      publishEvents: options.publishEvents !== false,

      /**
       * If true, direct() emits rtc:error to sender when target is missing.
       * Usually false because WebRTCSignalingHub already acks errors.
       */
      emitDirectErrors: options.emitDirectErrors === true,

      logger: options.logger || console,

      /**
       * Optional externally provided clients.
       * If omitted, this adapter creates three clients:
       * - command client
       * - pub client
       * - sub client
       */
      client: options.client || null,
      pub: options.pub || null,
      sub: options.sub || null,

      ...options
    };

    this.prefix = this.options.prefix;
    this.nodeId = String(this.options.nodeId);

    this.base = `${this.prefix}ws:rtc`;
    this.directChannel = `${this.base}:direct`;
    this.eventsChannel = `${this.base}:events`;

    this.client = this.options.client || createClient(this.redisOptions);
    this.pub = this.options.pub || createClient(this.redisOptions);
    this.sub = this.options.sub || createClient(this.redisOptions);

    this.io = null;

    this._started = false;
    this._subscribedDirect = false;
    this._subscribedEvents = false;
    this._heartbeatTimer = null;
    this._cleanupTimer = null;

    this._onMessage = (channel, payload) => this._handleMessage(channel, payload);

    this.stats = {
      registered: 0,
      unregistered: 0,
      found: 0,
      misses: 0,
      directPublished: 0,
      directDeliveredLocal: 0,
      directIgnored: 0,
      peerEventsPublished: 0,
      peerEventsReceived: 0,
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

    /**
     * WebRTCSignalingHub._deliverCluster() checks io.rtcDirectory,
     * io.rtcAdapter, or io.adapter as fallbacks.
     */
    try {
      io.rtcDirectory = this;
      io.rtcAdapter = this;
    } catch {}

    this.start();

    return this;
  }

  close() {
    return this.stop();
  }

  async stop() {
    if (!this._started) return;

    this._started = false;

    clearInterval(this._heartbeatTimer);
    clearInterval(this._cleanupTimer);

    this._heartbeatTimer = null;
    this._cleanupTimer = null;

    try {
      if (typeof this.sub.off === 'function') {
        this.sub.off('message', this._onMessage);
      } else if (typeof this.sub.removeListener === 'function') {
        this.sub.removeListener('message', this._onMessage);
      }
    } catch {}

    try {
      await this.cleanupNode(this.nodeId, { publish: true });
    } catch (error) {
      this._handleError(error);
    }

    try { await this.client.quit?.(); } catch {}
    try { await this.pub.quit?.(); } catch {}
    try { await this.sub.quit?.(); } catch {}

    this.emit('stop', { nodeId: this.nodeId, at: now() });
  }

  start() {
    if (this._started) return this;

    this._started = true;

    if (typeof this.sub.on === 'function') {
      this.sub.on('message', this._onMessage);

      this.sub.on('ready', () => {
        this._safe(this._subscribe());
      });

      this.sub.on('error', (error) => this._handleError(error));
    }

    if (typeof this.client.on === 'function') {
      this.client.on('error', (error) => this._handleError(error));
    }

    if (typeof this.pub.on === 'function') {
      this.pub.on('error', (error) => this._handleError(error));
    }

    this._safe(this._touchNode());
    this._safe(this._subscribe());

    this._heartbeatTimer = setInterval(() => {
      this._safe(this._touchNode());
    }, this.options.heartbeatMs);

    this._cleanupTimer = setInterval(() => {
      this._safe(this.cleanupStaleNodes());
    }, this.options.cleanupIntervalMs);

    this._heartbeatTimer.unref?.();
    this._cleanupTimer.unref?.();

    this.emit('start', {
      nodeId: this.nodeId,
      directChannel: this.directChannel,
      eventsChannel: this.eventsChannel,
      at: now()
    });

    return this;
  }

  async _subscribe() {
    if (!this.sub || typeof this.sub.subscribe !== 'function') return;

    if (!this._subscribedDirect) {
      await this.sub.subscribe(this.directChannel);
      this._subscribedDirect = true;
    }

    if (!this._subscribedEvents) {
      await this.sub.subscribe(this.eventsChannel);
      this._subscribedEvents = true;
    }
  }

  // ---------------------------------------------------------------------------
  // WebRTCSignalingHub directory contract
  // ---------------------------------------------------------------------------

  async registerPeer(ctx = {}) {
    const peer = this._normalizePeer(ctx);

    await this._touchNode();

    const token = this._token(peer.nsp, peer.room, peer.peerId);
    const ts = now();

    const commands = [
      ['SADD', this._nodesKey(), this.nodeId],
      ['SET', this._nodeHeartbeatKey(this.nodeId), '1', 'EX', this._nodeTtlSeconds()],

      ['SADD', this._nodePeersKey(this.nodeId), token],
      ['SADD', this._roomPeersKey(peer.nsp, peer.room), token],
      ['SADD', this._socketPeersKey(this.nodeId, peer.socketId), token],

      [
        'HSET',
        this._peerKey(token),
        'token', token,
        'nodeId', this.nodeId,
        'nsp', peer.nsp,
        'room', peer.room,
        'peerId', peer.peerId,
        'socketId', peer.socketId,
        'sessionId', peer.sessionId || '',
        'rtcRoom', peer.rtcRoom || rtcRoomKey(peer.room),
        'meta', safeJson(peer.meta ?? null),
        'capabilities', safeJson(peer.capabilities ?? null),
        'registeredAt', String(peer.registeredAt || ts),
        'updatedAt', String(ts)
      ],

      ['EXPIRE', this._peerKey(token), this._peerTtlSeconds()],
      ['EXPIRE', this._socketPeersKey(this.nodeId, peer.socketId), this._peerTtlSeconds()]
    ];

    await this._pipeline(commands);

    this.stats.registered++;

    const event = {
      type: 'peer:join',
      nodeId: this.nodeId,
      nsp: peer.nsp,
      room: peer.room,
      rtcRoom: peer.rtcRoom || rtcRoomKey(peer.room),
      peerId: peer.peerId,
      socketId: peer.socketId,
      sessionId: peer.sessionId || '',
      meta: peer.meta ?? null,
      capabilities: peer.capabilities ?? null,
      at: ts
    };

    this.emit('peer:join', event);
    await this._publishEvent(event);

    return {
      ok: true,
      token,
      nodeId: this.nodeId,
      ...peer
    };
  }

  async unregisterPeer(ctx = {}) {
    const nsp = normalizeNamespace(ctx.nsp || ctx.namespace || '/');
    const room = normalizeRoom(ctx.room);
    const peerId = normalizePeerId(ctx.peerId);

    const token = ctx.token || this._token(nsp, room, peerId);

    const meta = await this._metaForToken(token);
    await this._removeToken(token);

    this.stats.unregistered++;

    const event = {
      type: 'peer:leave',
      nodeId: meta?.nodeId || this.nodeId,
      nsp,
      room,
      rtcRoom: meta?.rtcRoom || rtcRoomKey(room),
      peerId,
      socketId: meta?.socketId || ctx.socketId || '',
      sessionId: meta?.sessionId || ctx.sessionId || '',
      reason: ctx.reason || 'unregister',
      at: now()
    };

    this.emit('peer:leave', event);
    await this._publishEvent(event);

    return true;
  }

  async findPeer(ctx = {}) {
    const nsp = normalizeNamespace(ctx.nsp || ctx.namespace || '/');
    const room = normalizeRoom(ctx.room);
    const peerId = normalizePeerId(ctx.peerId || ctx.to);

    const token = this._token(nsp, room, peerId);
    const meta = await this._metaForToken(token);

    if (!meta) {
      this.stats.misses++;
      await this._cleanupTokenIndexes(token, { nsp, room });
      return null;
    }

    const heartbeat = await this._send(['GET', this._nodeHeartbeatKey(meta.nodeId)]);
    if (!heartbeat) {
      this.stats.misses++;
      await this.cleanupNode(meta.nodeId, { publish: true, stale: true });
      return null;
    }

    this.stats.found++;
    return meta;
  }

  async listPeers(ctx = {}) {
    const nsp = normalizeNamespace(ctx.nsp || ctx.namespace || '/');
    const room = normalizeRoom(ctx.room);
    const exceptPeerId = ctx.exceptPeerId || ctx.except || null;

    const tokens = await this._smembers(this._roomPeersKey(nsp, room));
    const peers = [];

    for (const token of tokens) {
      const meta = await this._metaForToken(token);

      if (!meta) {
        await this._cleanupTokenIndexes(token, { nsp, room });
        continue;
      }

      if (exceptPeerId && meta.peerId === String(exceptPeerId)) continue;

      const heartbeat = await this._send(['GET', this._nodeHeartbeatKey(meta.nodeId)]);
      if (!heartbeat) {
        await this.cleanupNode(meta.nodeId, { publish: true, stale: true });
        continue;
      }

      peers.push(meta);
    }

    return peers;
  }

  /**
   * Direct signal delivery.
   *
   * Called by WebRTCSignalingHub._deliverCluster().
   * Expected ctx:
   * {
   *   nsp, room, sessionId,
   *   peerId, socketId, nodeId,
   *   event,
   *   payload,
   *   packet
   * }
   */
  async direct(ctx = {}) {
    const target = await this._resolveDirectTarget(ctx);

    if (!target) {
      this.stats.directIgnored++;
      return false;
    }

    const event = ctx.event || ctx.packet?.[0];
    const payload = ctx.payload ?? ctx.packet?.[1] ?? null;

    if (!event) {
      this.stats.directIgnored++;
      return false;
    }

    const packet = Array.isArray(ctx.packet)
      ? ctx.packet
      : [event, payload];

    /**
     * Same-node shortcut.
     */
    if (target.nodeId === this.nodeId) {
      const delivered = this._deliverLocal({
        nsp: target.nsp,
        room: target.room,
        socketId: target.socketId,
        peerId: target.peerId,
        event,
        payload,
        packet
      });

      return delivered
        ? { ok: true, delivered: 'local', nodeId: this.nodeId, socketId: target.socketId }
        : false;
    }

    const message = {
      type: 'rtc:direct',
      id: randomUUID(),
      version: 1,

      senderNodeId: this.nodeId,
      targetNodeId: target.nodeId,

      nsp: target.nsp,
      room: target.room,
      sessionId: ctx.sessionId || target.sessionId || '',

      peerId: target.peerId,
      socketId: target.socketId,

      event,
      payload,
      packet,

      sentAt: now(),
      expiresAt: now() + 15_000
    };

    await this._publish(this.directChannel, message);

    this.stats.directPublished++;

    return {
      ok: true,
      delivered: 'cluster',
      nodeId: target.nodeId,
      socketId: target.socketId,
      peerId: target.peerId
    };
  }

  // ---------------------------------------------------------------------------
  // Cleanup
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

    const tokens = await this._smembers(this._nodePeersKey(id));

    for (const token of tokens) {
      const meta = await this._metaForToken(token);
      await this._removeToken(token);

      if (meta && options.publish !== false) {
        await this._publishEvent({
          type: 'peer:leave',
          nodeId: id,
          nsp: meta.nsp,
          room: meta.room,
          rtcRoom: meta.rtcRoom || rtcRoomKey(meta.room),
          peerId: meta.peerId,
          socketId: meta.socketId,
          sessionId: meta.sessionId,
          reason: options.stale ? 'stale-node' : 'node-cleanup',
          at: now()
        });
      }
    }

    await this._pipeline([
      ['DEL', this._nodePeersKey(id)],
      ['DEL', this._nodeHeartbeatKey(id)],
      ['SREM', this._nodesKey(), id]
    ]);

    this.emit(options.stale ? 'node:stale-cleaned' : 'node:cleaned', {
      nodeId: id,
      count: tokens.length,
      at: now()
    });

    return tokens.length;
  }

  // ---------------------------------------------------------------------------
  // Pub/Sub handlers
  // ---------------------------------------------------------------------------

  _handleMessage(channel, payload) {
    if (channel === this.directChannel) {
      this._handleDirectMessage(payload);
      return;
    }

    if (channel === this.eventsChannel) {
      this._handlePeerEvent(payload);
    }
  }

  _handleDirectMessage(payload) {
    let msg;

    try {
      msg = typeof payload === 'string' ? JSON.parse(payload) : payload;
    } catch {
      this.stats.directIgnored++;
      return;
    }

    if (!msg || msg.type !== 'rtc:direct') {
      this.stats.directIgnored++;
      return;
    }

    if (msg.senderNodeId === this.nodeId) {
      this.stats.directIgnored++;
      return;
    }

    if (msg.targetNodeId && msg.targetNodeId !== this.nodeId) {
      this.stats.directIgnored++;
      return;
    }

    if (msg.expiresAt && Number(msg.expiresAt) < now()) {
      this.stats.directIgnored++;
      return;
    }

    const delivered = this._deliverLocal(msg);

    if (delivered) {
      this.stats.directDeliveredLocal++;
      this.emit('direct:delivered', {
        id: msg.id,
        nsp: msg.nsp,
        room: msg.room,
        socketId: msg.socketId,
        peerId: msg.peerId,
        event: msg.event,
        at: now()
      });
    } else {
      this.stats.directIgnored++;

      if (this.options.emitDirectErrors) {
        this._emitLocalError(msg, 'RTC_DIRECT_TARGET_MISSING', 'Target socket not found on this node');
      }
    }
  }

  _handlePeerEvent(payload) {
    let msg;

    try {
      msg = typeof payload === 'string' ? JSON.parse(payload) : payload;
    } catch {
      return;
    }

    if (!msg || msg.nodeId === this.nodeId) return;

    this.stats.peerEventsReceived++;

    if (msg.type === 'peer:join') {
      this._notifyLocalRtcRoom(msg.nsp, msg.room, RTC_PEER_JOINED, {
        room: msg.room,
        sessionId: msg.sessionId || '',
        peerId: msg.peerId,
        meta: msg.meta ?? null,
        capabilities: msg.capabilities ?? null,
        topology: msg.topology || null,
        nodeId: msg.nodeId,
        remote: true,
        at: msg.at || now()
      });
      return;
    }

    if (msg.type === 'peer:leave') {
      this._notifyLocalRtcRoom(msg.nsp, msg.room, RTC_PEER_LEFT, {
        room: msg.room,
        sessionId: msg.sessionId || '',
        peerId: msg.peerId,
        reason: msg.reason || 'leave',
        nodeId: msg.nodeId,
        remote: true,
        at: msg.at || now()
      });
    }
  }

  _deliverLocal(msg) {
    const nsp = normalizeNamespace(msg.nsp || '/');
    const socketIdValue = String(msg.socketId || '');
    const event = msg.event || msg.packet?.[0];
    const payload = msg.payload ?? msg.packet?.[1] ?? null;

    if (!socketIdValue || !event) return false;

    const ns = this._namespace(nsp);
    const socket = ns?.sockets?.get?.(socketIdValue);

    if (!socket) return false;

    try {
      if (typeof socket.systemEmit === 'function') {
        socket.systemEmit(event, payload);
        return true;
      }

      if (typeof socket.rawSend === 'function') {
        socket.rawSend(asPacket(event, payload));
        return true;
      }

      if (typeof socket.emit === 'function') {
        socket.emit(event, payload);
        return true;
      }
    } catch (error) {
      this._handleError(error);
    }

    return false;
  }

  _notifyLocalRtcRoom(nspName, room, event, payload) {
    const ns = this._namespace(nspName);
    if (!ns?.rooms) return 0;

    const rtcRoom = rtcRoomKey(room);
    const packet = asPacket(event, payload);

    let delivered = 0;

    try {
      const members = typeof ns.rooms.members === 'function'
        ? ns.rooms.members(rtcRoom)
        : [];

      for (const socket of members) {
        try {
          if (typeof socket.rawSend === 'function') {
            socket.rawSend(packet);
            delivered++;
          }
        } catch (error) {
          this._handleError(error);
        }
      }
    } catch (error) {
      this._handleError(error);
    }

    return delivered;
  }

  _emitLocalError(msg, code, message) {
    this._deliverLocal({
      ...msg,
      event: RTC_ERROR,
      payload: {
        code,
        message,
        peerId: msg.peerId || null,
        room: msg.room || null,
        at: now()
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  async _resolveDirectTarget(ctx) {
    const socketIdValue = socketId(ctx.socketId || ctx.socket);
    const nsp = normalizeNamespace(ctx.nsp || ctx.namespace || '/');
    const room = ctx.room ? normalizeRoom(ctx.room) : null;
    const peerId = ctx.peerId ? normalizePeerId(ctx.peerId) : null;

    if (ctx.nodeId && socketIdValue) {
      return {
        nodeId: String(ctx.nodeId),
        nsp,
        room,
        peerId,
        socketId: socketIdValue,
        sessionId: ctx.sessionId || ''
      };
    }

    if (room && peerId) {
      const found = await this.findPeer({ nsp, room, peerId });
      if (found) return found;
    }

    return null;
  }

  _normalizePeer(ctx) {
    const nsp = normalizeNamespace(ctx.nsp || ctx.namespace || '/');
    const room = normalizeRoom(ctx.room);
    const peerId = normalizePeerId(ctx.peerId);
    const socketIdValue = socketId(ctx.socketId || ctx.socket);

    if (!socketIdValue) {
      throw new Error('[RedisRtcDirectoryAdapter] socketId is required');
    }

    return {
      nsp,
      room,
      peerId,
      socketId: socketIdValue,
      sessionId: ctx.sessionId || '',
      rtcRoom: ctx.rtcRoom || rtcRoomKey(room),
      meta: ctx.meta ?? null,
      capabilities: ctx.capabilities ?? null,
      registeredAt: ctx.registeredAt || now()
    };
  }

  async _touchNode() {
    await this._pipeline([
      ['SADD', this._nodesKey(), this.nodeId],
      ['SET', this._nodeHeartbeatKey(this.nodeId), '1', 'EX', this._nodeTtlSeconds()]
    ]);
  }

  async _metaForToken(token) {
    const raw = await this._send(['HGETALL', this._peerKey(token)]);
    const obj = hashArrayToObject(raw);

    if (!obj.token) return null;

    return {
      token: obj.token,
      nodeId: obj.nodeId || '',
      nsp: obj.nsp || '/',
      room: obj.room || '',
      peerId: obj.peerId || '',
      socketId: obj.socketId || '',
      sessionId: obj.sessionId || '',
      rtcRoom: obj.rtcRoom || rtcRoomKey(obj.room || ''),
      meta: safeParseJson(obj.meta, null),
      capabilities: safeParseJson(obj.capabilities, null),
      registeredAt: Number(obj.registeredAt || 0),
      updatedAt: Number(obj.updatedAt || 0)
    };
  }

  async _removeToken(token) {
    const meta = await this._metaForToken(token);
    const parsed = this._parseToken(token);

    if (!meta && !parsed) return false;

    const nsp = meta?.nsp || parsed?.nsp;
    const room = meta?.room || parsed?.room;
    const peerId = meta?.peerId || parsed?.peerId;
    const nodeId = meta?.nodeId || parsed?.nodeId || this.nodeId;
    const socketIdValue = meta?.socketId || '';

    const commands = [
      ['DEL', this._peerKey(token)],
      ['SREM', this._nodePeersKey(nodeId), token],
      ['SREM', this._roomPeersKey(nsp, room), token]
    ];

    if (socketIdValue) {
      commands.push(['SREM', this._socketPeersKey(nodeId, socketIdValue), token]);
    }

    await this._pipeline(commands);

    return !!peerId;
  }

  async _cleanupTokenIndexes(token, fallback = {}) {
    const parsed = this._parseToken(token);
    const nsp = fallback.nsp || parsed?.nsp;
    const room = fallback.room || parsed?.room;
    const nodeId = fallback.nodeId || parsed?.nodeId;

    const commands = [['DEL', this._peerKey(token)]];

    if (nsp && room) commands.push(['SREM', this._roomPeersKey(nsp, room), token]);
    if (nodeId) commands.push(['SREM', this._nodePeersKey(nodeId), token]);

    await this._pipeline(commands);
  }

  async _publishEvent(event) {
    if (!this.options.publishEvents) return;

    await this._publish(this.eventsChannel, event);
    this.stats.peerEventsPublished++;
  }

  async _publish(channel, message) {
    const payload = typeof message === 'string' ? message : safeJson(message);

    if (this.pub && typeof this.pub.publish === 'function') {
      return this.pub.publish(channel, payload);
    }

    if (this.pub && typeof this.pub.sendCommand === 'function') {
      return this.pub.sendCommand(['PUBLISH', channel, payload]);
    }

    throw new Error('[RedisRtcDirectoryAdapter] publisher must expose publish() or sendCommand()');
  }

  async _pipeline(commands) {
    const tasks = [];

    for (const command of commands) {
      if (!Array.isArray(command) || command.length === 0) continue;
      tasks.push(this._send(command));
    }

    if (!tasks.length) return [];
    return Promise.all(tasks);
  }

  async _send(args) {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw new Error('[RedisRtcDirectoryAdapter] Redis client must expose sendCommand(args)');
    }

    return this.client.sendCommand(args);
  }

  async _smembers(key) {
    const out = await this._send(['SMEMBERS', key]);
    return Array.isArray(out) ? out.map(String) : [];
  }

  _safe(promise) {
    Promise.resolve(promise).catch((error) => this._handleError(error));
  }

  _handleError(error) {
    this.stats.errors++;

    try {
      this.emit('error', error);
    } catch {}

    try {
      this.options.logger?.warn?.('[RedisRtcDirectoryAdapter] error', error);
    } catch {}
  }

  _namespace(nspName) {
    const name = normalizeNamespace(nspName);

    try {
      if (this.io?._namespaces && typeof this.io._namespaces.get === 'function') {
        return this.io._namespaces.get(name) || null;
      }

      if (this.io?.namespaces && typeof this.io.namespaces.get === 'function') {
        return this.io.namespaces.get(name) || null;
      }

      if (typeof this.io?.of === 'function') {
        return this.io.of(name);
      }
    } catch {}

    return null;
  }

  metrics() {
    return {
      nodeId: this.nodeId,
      directChannel: this.directChannel,
      eventsChannel: this.eventsChannel,
      started: this._started,
      ...this.stats
    };
  }

  _peerTtlSeconds() {
    return Math.max(1, Math.ceil(this.options.peerTtlMs / 1000));
  }

  _nodeTtlSeconds() {
    return Math.max(1, Math.ceil(this.options.nodeTtlMs / 1000));
  }

  _token(nsp, room, peerId, nodeId = this.nodeId) {
    return [
      encodePart(nodeId),
      encodePart(normalizeNamespace(nsp)),
      encodePart(normalizeRoom(room)),
      encodePart(normalizePeerId(peerId))
    ].join('.');
  }

  _parseToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 4) return null;

    try {
      return {
        nodeId: decodePart(parts[0]),
        nsp: normalizeNamespace(decodePart(parts[1])),
        room: decodePart(parts[2]),
        peerId: decodePart(parts[3])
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

  _nodePeersKey(nodeId) {
    return `${this.base}:node:${encodePart(nodeId)}:peers`;
  }

  _roomPeersKey(nsp, room) {
    return `${this.base}:room:${encodePart(normalizeNamespace(nsp))}:${encodePart(normalizeRoom(room))}:peers`;
  }

  _socketPeersKey(nodeId, socketIdValue) {
    return `${this.base}:socket:${encodePart(nodeId)}:${encodePart(socketIdValue)}:peers`;
  }

  _peerKey(token) {
    return `${this.base}:peer:${token}`;
  }
}
