'use strict';
// src/ws/skins/events/redis-adapter.js

import { Buffer } from 'node:buffer';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { RoomManager } from './room-manager.js';
import { createClient } from '#redis';
import {
  packClusterBroadcast,
  unpackClusterBroadcast
} from './protocol.js';

/**
 * RawNode RedisClusterAdapter
 * ---------------------------------------------------------------------------
 * Enterprise-grade Redis pub/sub room fanout adapter for RawNode's event skin.
 *
 * Responsibilities:
 * - Keep local room membership fast and synchronous through RoomManager.
 * - Publish already-packed event payloads to Redis for other RawNode nodes.
 * - Receive Redis cluster broadcasts and fan them out to local sockets.
 *
 * Non-responsibilities:
 * - Distributed presence/membership. Use RedisPresenceAdapter for that.
 * - ACK routing across nodes. Broadcasts are intentionally fire-and-forget.
 * - Durable delivery. Redis pub/sub is realtime fanout, not a queue.
 *
 * Compatibility preserved:
 * - new RedisClusterAdapter(redisOptions, prefix, { namespace })
 * - join(room, socket)
 * - leave(room, socket)
 * - leaveAll(socket)
 * - broadcast(room, data, senderSocket?)
 * - close()
 */

export const REDIS_CLUSTER_ADAPTER_VERSION = '2.0.0';

const DEFAULT_PREFIX = 'rawnode:';
const DEFAULT_CHANNEL_BASE = 'ws:rooms';
const DEFAULT_MAX_DATA_BYTES = 1024 * 1024;
const DEFAULT_MAX_CLUSTER_PACKET_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_QUEUE_MESSAGES = 4096;
const DEFAULT_MAX_QUEUE_BYTES = 8 * 1024 * 1024;
const DEFAULT_DEDUPE_TTL_MS = 30_000;
const DEFAULT_DEDUPE_MAX = 20_000;
const SIGNED_ENVELOPE_TYPE = 'rawnode.ws.cluster.signed.v1';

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

function normalizePrefix(prefix) {
  let p = String(prefix || DEFAULT_PREFIX).trim();
  if (!p) p = DEFAULT_PREFIX;
  if (!p.endsWith(':')) p += ':';
  return p;
}

function normalizeNamespace(namespace) {
  let nsp = String(namespace || '/').trim();
  if (!nsp) nsp = '/';
  if (!nsp.startsWith('/')) nsp = `/${nsp}`;
  if (nsp.length > 1 && nsp.endsWith('/')) nsp = nsp.slice(0, -1);
  return nsp;
}

function normalizeRoom(room) {
  const value = String(room ?? '').trim();
  if (!value) {
    throw new Error('[RedisClusterAdapter] room is required.');
  }
  return value;
}

function byteLength(value) {
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return Buffer.byteLength(String(value ?? ''));
}

function toWireString(data) {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');

  try {
    return JSON.stringify(data);
  } catch {
    return String(data ?? '');
  }
}

function payloadToString(payload) {
  if (typeof payload === 'string') return payload;
  if (Buffer.isBuffer(payload)) return payload.toString('utf8');
  return String(payload ?? '');
}

function encodePart(value) {
  return Buffer.from(String(value ?? ''), 'utf8').toString('base64url');
}

function makeServerId() {
  return `${process.pid || 0}-${randomBytes(9).toString('base64url')}`;
}

function clientLooksReady(client) {
  if (!client) return false;

  const status = String(client.status || client.readyState || client.state || '').toLowerCase();

  return client.ready === true ||
    client.isReady === true ||
    client.connected === true ||
    status === 'ready' ||
    status === 'connected' ||
    status === 'open';
}

function callMaybePromise(value, onError = null) {
  if (value && typeof value.then === 'function') {
    value.catch((error) => {
      if (typeof onError === 'function') onError(error);
    });
  }
}

function removeListener(target, event, handler) {
  if (!target || !event || !handler) return;

  try {
    if (typeof target.off === 'function') {
      target.off(event, handler);
      return;
    }

    if (typeof target.removeListener === 'function') {
      target.removeListener(event, handler);
    }
  } catch {
    // listener cleanup must be safe
  }
}

function safeCompareHex(a, b) {
  const left = Buffer.from(String(a || ''), 'hex');
  const right = Buffer.from(String(b || ''), 'hex');

  return left.length === right.length && timingSafeEqual(left, right);
}

function normalizeAdapterOptions(prefix, meta = {}) {
  const raw = isPlainObject(meta) ? meta : Object.create(null);
  const adapter = isPlainObject(raw.adapter) ? raw.adapter : Object.create(null);
  const merged = { ...adapter, ...raw };

  const normalizedPrefix = normalizePrefix(prefix ?? merged.prefix ?? DEFAULT_PREFIX);
  const namespace = normalizeNamespace(merged.namespace || '/');

  const channelBase = String(merged.channelBase || merged.channel || DEFAULT_CHANNEL_BASE)
    .trim()
    .replace(/^:+/, '')
    .replace(/:+$/, '') || DEFAULT_CHANNEL_BASE;

  const channelPerNamespace = merged.channelPerNamespace === true;
  const channel = channelPerNamespace
    ? `${normalizedPrefix}${channelBase}:${encodePart(namespace)}`
    : `${normalizedPrefix}${channelBase}`;

  const protocolOptions = isPlainObject(merged.protocolOptions)
    ? { ...merged.protocolOptions }
    : Object.create(null);

  protocolOptions.maxClusterPacketBytes = toPositiveInt(
    merged.maxClusterPacketBytes ?? protocolOptions.maxClusterPacketBytes,
    DEFAULT_MAX_CLUSTER_PACKET_BYTES
  );

  return {
    prefix: normalizedPrefix,
    namespace,
    channel,
    channelBase,
    channelPerNamespace,

    serverId: String(
      merged.serverId ||
      merged.nodeId ||
      process.env.RAWNODE_NODE_ID ||
      process.env.NODE_ID ||
      makeServerId()
    ),

    roomOptions: isPlainObject(merged.roomOptions) ? merged.roomOptions : Object.create(null),

    observable: merged.observable !== false,
    logger: merged.logger || null,
    metrics: merged.metrics || null,
    events: merged.events || null,
    hooks: isPlainObject(merged.hooks) ? merged.hooks : null,
    debug: merged.debug === true,

    autoConnect: merged.autoConnect !== false,
    subscribe: merged.subscribe !== false,
    closeClients: merged.closeClients !== false,

    publishLocal: merged.publishLocal !== false,
    publishRemote: merged.publishRemote !== false,

    queueWhenNotReady: merged.queueWhenNotReady === true,
    maxQueueMessages: toNonNegativeInt(merged.maxQueueMessages, DEFAULT_MAX_QUEUE_MESSAGES),
    maxQueueBytes: toNonNegativeInt(merged.maxQueueBytes, DEFAULT_MAX_QUEUE_BYTES),

    maxDataBytes: toPositiveInt(merged.maxDataBytes, DEFAULT_MAX_DATA_BYTES),
    maxRoomBytes: toPositiveInt(merged.maxRoomBytes, 512),

    acceptLegacyPackets: merged.acceptLegacyPackets !== false,

    clusterSecret: merged.clusterSecret || merged.secret || null,
    requireSignedPackets: merged.requireSignedPackets === true,
    signPackets: merged.signPackets !== false,

    dedupe: merged.dedupe !== false,
    dedupeTtlMs: toPositiveInt(merged.dedupeTtlMs, DEFAULT_DEDUPE_TTL_MS),
    dedupeMax: toPositiveInt(merged.dedupeMax, DEFAULT_DEDUPE_MAX),

    allowRemotePacket: typeof merged.allowRemotePacket === 'function'
      ? merged.allowRemotePacket
      : null,

    protocolOptions
  };
}

function makeStats() {
  const ts = now();

  return {
    createdAt: ts,
    readyAt: 0,
    closedAt: 0,

    pubReadyAt: 0,
    subReadyAt: 0,
    subscribedAt: 0,

    redisErrors: 0,
    publishErrors: 0,
    subscribeErrors: 0,

    localBroadcasts: 0,
    localRecipients: 0,

    remotePublishes: 0,
    remoteReceives: 0,
    remoteApplied: 0,
    remoteRecipients: 0,

    remoteIgnored: 0,
    remoteMalformed: 0,
    remoteDenied: 0,
    remoteDuplicates: 0,
    remoteLoops: 0,
    remoteNamespaceSkips: 0,

    publishQueued: 0,
    publishQueueFlushes: 0,
    publishDropped: 0,

    bytesIn: 0,
    bytesOut: 0,

    lastLocalBroadcastAt: 0,
    lastRemoteReceiveAt: 0,
    lastPublishAt: 0,
    lastErrorAt: 0
  };
}

export class RedisClusterAdapter extends RoomManager {
  /**
   * @param {Object} redisOptions - Redis connection options { host, port, password, ... }
   * @param {string} prefix - Channel prefix, default "rawnode:"
   * @param {Object} meta - Adapter options. Supports { namespace, serverId, protocolOptions, logger, metrics, hooks, ... }
   */
  constructor(redisOptions = {}, prefix = DEFAULT_PREFIX, meta = {}) {
    const adapter = normalizeAdapterOptions(prefix, meta);

    super({
      namespace: adapter.namespace,
      observable: adapter.observable,
      ...(adapter.roomOptions || {})
    });

    this.redisOptions = redisOptions || Object.create(null);
    this.adapter = adapter;

    this.prefix = adapter.prefix;
    this.namespace = adapter.namespace;
    this.serverId = adapter.serverId;
    this.channel = adapter.channel;
    this.protocolOptions = adapter.protocolOptions;

    this.pub = meta.publisher || meta.pub || createClient(this.redisOptions);
    this.sub = meta.subscriber || meta.sub || createClient(this.redisOptions);

    this._ownsPub = !(meta.publisher || meta.pub);
    this._ownsSub = !(meta.subscriber || meta.sub);

    /**
     * Backward-compatible field used by the old adapter.
     * It means "subscriber is subscribed enough for cluster traffic."
     */
    this._ready = false;

    this._pubReady = clientLooksReady(this.pub);
    this._subReady = clientLooksReady(this.sub);
    this._subscribed = false;
    this._closed = false;

    this._clientListeners = [];

    this._publishQueue = [];
    this._publishQueueOffset = 0;
    this._publishQueueBytes = 0;

    this._seen = new Map();
    this._seenSweepAt = now();

    this.clusterStats = makeStats();

    this._bindRedisLifecycle();
    this._maybeConnectClients();

    if (this._subReady && this.adapter.subscribe) {
      this._subscribe();
    }

    if (this._canPublish()) {
      this._flushPublishQueue();
    }
  }

  get ready() {
    return !this._closed && this._ready && this._canPublish();
  }

  get closed() {
    return this._closed;
  }

  get pendingPublishes() {
    return Math.max(0, this._publishQueue.length - this._publishQueueOffset);
  }

  // ---------------------------------------------------------------------------
  // Redis lifecycle
  // ---------------------------------------------------------------------------

  _onClient(client, event, handler) {
    if (!client || typeof client.on !== 'function') return;

    client.on(event, handler);
    this._clientListeners.push([client, event, handler]);
  }

  _bindRedisLifecycle() {
    this._onClient(this.pub, 'ready', () => {
      this._pubReady = true;
      this.clusterStats.pubReadyAt = now();
      this._markReadyIfPossible();
      this._flushPublishQueue();

      this._emitCluster('redis:pub:ready', {
        namespace: this.namespace,
        channel: this.channel,
        at: this.clusterStats.pubReadyAt
      });
    });

    this._onClient(this.sub, 'ready', () => {
      this._subReady = true;
      this.clusterStats.subReadyAt = now();
      this._markReadyIfPossible();

      if (this.adapter.subscribe) {
        this._subscribe();
      }

      this._emitCluster('redis:sub:ready', {
        namespace: this.namespace,
        channel: this.channel,
        at: this.clusterStats.subReadyAt
      });
    });

    for (const event of ['end', 'close', 'disconnect']) {
      this._onClient(this.pub, event, () => {
        this._pubReady = false;

        this._emitCluster('redis:pub:down', {
          namespace: this.namespace,
          channel: this.channel,
          event,
          at: now()
        });
      });

      this._onClient(this.sub, event, () => {
        this._subReady = false;
        this._subscribed = false;
        this._ready = false;

        this._emitCluster('redis:sub:down', {
          namespace: this.namespace,
          channel: this.channel,
          event,
          at: now()
        });
      });
    }

    this._onClient(this.pub, 'error', (error) => {
      this._handleError(error, 'redis:pub:error');
    });

    this._onClient(this.sub, 'error', (error) => {
      this._handleError(error, 'redis:sub:error');
    });

    this._onClient(this.sub, 'message', (channel, payload) => {
      if (String(channel) !== this.channel) return;
      this._handleClusterPayload(payload);
    });
  }

  _maybeConnectClients() {
    if (!this.adapter.autoConnect) return;

    this._maybeConnect(this.pub, 'pub');
    this._maybeConnect(this.sub, 'sub');
  }

  _maybeConnect(client, role) {
    if (!client || typeof client.connect !== 'function') return;
    if (clientLooksReady(client)) return;

    const status = String(client.status || client.readyState || client.state || '').toLowerCase();
    if (status === 'connecting' || status === 'opening') return;

    try {
      callMaybePromise(client.connect(), (error) => {
        this._handleError(error, `redis:${role}:connect`);
      });
    } catch (error) {
      this._handleError(error, `redis:${role}:connect`);
    }
  }

  _subscribe() {
    if (this._closed || this._subscribed || !this.sub || typeof this.sub.subscribe !== 'function') {
      return false;
    }

    try {
      const ret = this.sub.subscribe(this.channel);

      if (ret && typeof ret.then === 'function') {
        ret
          .then(() => this._markSubscribed())
          .catch((error) => {
            this.clusterStats.subscribeErrors++;
            this._handleError(error, 'redis:subscribe');
          });
      } else {
        this._markSubscribed();
      }

      return true;
    } catch (error) {
      this.clusterStats.subscribeErrors++;
      this._handleError(error, 'redis:subscribe');
      return false;
    }
  }

  _markSubscribed() {
    if (this._closed) return;

    this._subscribed = true;
    this._ready = true;

    const ts = now();

    this.clusterStats.subscribedAt = ts;
    this._markReadyIfPossible();

    this._emitCluster('redis:subscribed', {
      namespace: this.namespace,
      channel: this.channel,
      at: ts
    });
  }

  _markReadyIfPossible() {
    if (this.clusterStats.readyAt) return;

    if (this._subReady || this._subscribed) {
      this.clusterStats.readyAt = now();

      this._emitCluster('ready', {
        namespace: this.namespace,
        channel: this.channel,
        serverId: this.serverId,
        at: this.clusterStats.readyAt
      });
    }
  }

  _canPublish() {
    if (this._closed || !this.pub || typeof this.pub.publish !== 'function') {
      return false;
    }

    return this._pubReady ||
      this._subReady ||
      this._ready ||
      clientLooksReady(this.pub);
  }

  // ---------------------------------------------------------------------------
  // Broadcast
  // ---------------------------------------------------------------------------

  /**
   * Broadcast locally, then publish to Redis for other nodes.
   *
   * The payload should already be an EventProtocol-packed string by the caller.
   * If a Buffer/object is supplied, this adapter safely converts it to a string.
   */
  broadcast(room, data, senderSocket = null, options = {}) {
    const normalizedRoom = normalizeRoom(room);

    if (byteLength(normalizedRoom) > this.adapter.maxRoomBytes) {
      this.clusterStats.publishDropped++;
      this._emitCluster('cluster:drop', {
        reason: 'room-too-large',
        room: normalizedRoom,
        namespace: this.namespace,
        at: now()
      });
      return null;
    }

    let localResult = null;

    if (this.adapter.publishLocal) {
      localResult = super.broadcast(normalizedRoom, data, senderSocket, options);

      this.clusterStats.localBroadcasts++;
      this.clusterStats.localRecipients += Number(localResult?.sent || 0);
      this.clusterStats.lastLocalBroadcastAt = now();
    }

    if (this.adapter.publishRemote) {
      this._publishClusterBroadcast(normalizedRoom, data);
    }

    return localResult;
  }

  publishOnly(room, data) {
    return this._publishClusterBroadcast(normalizeRoom(room), data);
  }

  _publishClusterBroadcast(room, data) {
    if (this._closed) return false;

    const wireData = toWireString(data);
    const dataBytes = byteLength(wireData);

    if (dataBytes > this.adapter.maxDataBytes) {
      this.clusterStats.publishDropped++;

      this._emitCluster('cluster:drop', {
        reason: 'data-too-large',
        room,
        namespace: this.namespace,
        bytes: dataBytes,
        max: this.adapter.maxDataBytes,
        at: now()
      });

      return false;
    }

    let payload;

    try {
      payload = packClusterBroadcast({
        senderServer: this.serverId,
        nsp: this.namespace,
        room,
        data: wireData
      }, this.protocolOptions);
    } catch (error) {
      this.clusterStats.publishDropped++;
      this._handleError(error, 'cluster:pack', { room });
      return false;
    }

    payload = this._maybeSignPayload(payload);

    if (!this._canPublish()) {
      if (this.adapter.queueWhenNotReady) {
        return this._enqueuePublish(payload, room);
      }

      this.clusterStats.publishDropped++;

      this._emitCluster('cluster:drop', {
        reason: 'redis-not-ready',
        room,
        namespace: this.namespace,
        pending: this.pendingPublishes,
        at: now()
      });

      return false;
    }

    return this._publishPayload(payload, room);
  }

  _publishPayload(payload, room = null) {
    try {
      const ret = this.pub.publish(this.channel, payload);

      this.clusterStats.remotePublishes++;
      this.clusterStats.bytesOut += byteLength(payload);
      this.clusterStats.lastPublishAt = now();

      this._metric('rawnode.ws.redis.publish', 1, {
        namespace: this.namespace,
        channel: this.channel
      });

      this._emitCluster('cluster:publish', {
        namespace: this.namespace,
        channel: this.channel,
        room,
        bytes: byteLength(payload),
        at: this.clusterStats.lastPublishAt
      });

      callMaybePromise(ret, (error) => {
        this.clusterStats.publishErrors++;
        this._handleError(error, 'redis:publish:promise', { room });
      });

      return true;
    } catch (error) {
      this.clusterStats.publishErrors++;
      this._handleError(error, 'redis:publish', { room });

      if (this.adapter.queueWhenNotReady) {
        return this._enqueuePublish(payload, room);
      }

      return false;
    }
  }

  _enqueuePublish(payload, room = null) {
    const bytes = byteLength(payload);

    if (
      this.adapter.maxQueueMessages === 0 ||
      this.pendingPublishes >= this.adapter.maxQueueMessages ||
      this._publishQueueBytes + bytes > this.adapter.maxQueueBytes
    ) {
      this.clusterStats.publishDropped++;

      this._emitCluster('cluster:drop', {
        reason: 'publish-queue-full',
        room,
        namespace: this.namespace,
        pending: this.pendingPublishes,
        pendingBytes: this._publishQueueBytes,
        bytes,
        at: now()
      });

      return false;
    }

    this._publishQueue.push({
      payload,
      room,
      bytes,
      queuedAt: now()
    });

    this._publishQueueBytes += bytes;
    this.clusterStats.publishQueued++;

    this._emitCluster('cluster:queued', {
      namespace: this.namespace,
      room,
      pending: this.pendingPublishes,
      pendingBytes: this._publishQueueBytes,
      at: now()
    });

    return true;
  }

  _flushPublishQueue() {
    if (!this._canPublish() || this.pendingPublishes === 0) return 0;

    let flushed = 0;

    while (this._publishQueueOffset < this._publishQueue.length && this._canPublish()) {
      const item = this._publishQueue[this._publishQueueOffset++];

      if (!item) continue;

      this._publishQueueBytes = Math.max(0, this._publishQueueBytes - item.bytes);

      if (this._publishPayload(item.payload, item.room)) {
        flushed++;
      }
    }

    if (this._publishQueueOffset > 1024 || this._publishQueueOffset === this._publishQueue.length) {
      this._publishQueue = this._publishQueue.slice(this._publishQueueOffset);
      this._publishQueueOffset = 0;
    }

    if (flushed > 0) {
      this.clusterStats.publishQueueFlushes++;

      this._emitCluster('cluster:queue:flush', {
        namespace: this.namespace,
        flushed,
        pending: this.pendingPublishes,
        pendingBytes: this._publishQueueBytes,
        at: now()
      });
    }

    return flushed;
  }

  // ---------------------------------------------------------------------------
  // Remote packet handling
  // ---------------------------------------------------------------------------

  _handleClusterPayload(payload) {
    if (this._closed) return;

    const raw = payloadToString(payload);
    this.clusterStats.bytesIn += byteLength(raw);
    this.clusterStats.lastRemoteReceiveAt = now();

    const decoded = this._decodeClusterPayload(raw);

    if (!decoded.ok) {
      this.clusterStats.remoteMalformed++;
      this.clusterStats.remoteIgnored++;

      this._emitCluster('cluster:malformed', {
        namespace: this.namespace,
        channel: this.channel,
        error: decoded.error,
        message: decoded.error?.message || String(decoded.error || 'Invalid cluster packet'),
        at: now()
      });

      return;
    }

    const packet = decoded.packet;

    if (packet.senderServer === this.serverId) {
      this.clusterStats.remoteLoops++;
      this.clusterStats.remoteIgnored++;
      return;
    }

    if (packet.nsp && normalizeNamespace(packet.nsp) !== this.namespace) {
      this.clusterStats.remoteNamespaceSkips++;
      this.clusterStats.remoteIgnored++;
      return;
    }

    if (this.adapter.dedupe && this._isDuplicate(raw)) {
      this.clusterStats.remoteDuplicates++;
      this.clusterStats.remoteIgnored++;
      return;
    }

    if (!this._allowRemotePacket(packet, raw)) {
      this.clusterStats.remoteDenied++;
      this.clusterStats.remoteIgnored++;
      return;
    }

    this.clusterStats.remoteReceives++;

    let result = null;

    try {
      result = super.broadcast(packet.room, packet.data, null);

      this.clusterStats.remoteApplied++;
      this.clusterStats.remoteRecipients += Number(result?.sent || 0);

      this._metric('rawnode.ws.redis.remote_apply', 1, {
        namespace: this.namespace,
        channel: this.channel
      });

      this._emitCluster('cluster:receive', {
        namespace: this.namespace,
        channel: this.channel,
        room: packet.room,
        senderServer: packet.senderServer,
        bytes: byteLength(packet.data),
        result,
        at: now()
      });
    } catch (error) {
      this._handleError(error, 'cluster:apply', {
        room: packet.room,
        senderServer: packet.senderServer
      });
    }
  }

  _decodeClusterPayload(raw) {
    const unsigned = this._maybeUnsignPayload(raw);

    if (!unsigned.ok) {
      return unsigned;
    }

    const decoded = unpackClusterBroadcast(unsigned.payload, this.protocolOptions);
    if (decoded?.ok) {
      const packet = decoded.packet || decoded.value || decoded.data || decoded;

      return {
        ok: true,
        packet: {
          senderServer: packet.senderServer,
          nsp: normalizeNamespace(packet.nsp || '/'),
          room: normalizeRoom(packet.room),
          data: String(packet.data ?? '')
        }
      };
    }

    if (!this.adapter.acceptLegacyPackets) {
      return {
        ok: false,
        error: decoded?.error || new Error('Invalid cluster packet.')
      };
    }

    return this._decodeLegacyPacket(unsigned.payload, decoded?.error);
  }

  _decodeLegacyPacket(raw, originalError = null) {
    let packet;

    try {
      packet = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        error: originalError || new Error('Invalid cluster JSON packet.')
      };
    }

    if (!isPlainObject(packet)) {
      return {
        ok: false,
        error: originalError || new Error('Cluster packet must be an object.')
      };
    }

    if (
      typeof packet.senderServer !== 'string' ||
      typeof packet.room !== 'string' ||
      typeof packet.data !== 'string'
    ) {
      return {
        ok: false,
        error: originalError || new Error('Cluster packet has invalid field types.')
      };
    }

    return {
      ok: true,
      packet: {
        senderServer: packet.senderServer,
        nsp: normalizeNamespace(packet.nsp || this.namespace),
        room: normalizeRoom(packet.room),
        data: packet.data
      }
    };
  }

  _allowRemotePacket(packet, raw) {
    const fn = this.adapter.allowRemotePacket || this.adapter.hooks?.allowRemotePacket;

    if (typeof fn !== 'function') return true;

    try {
      return fn({
        adapter: this,
        packet,
        raw,
        namespace: this.namespace,
        channel: this.channel,
        serverId: this.serverId
      }) !== false;
    } catch (error) {
      this._handleError(error, 'hook:allowRemotePacket');
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Signing / dedupe
  // ---------------------------------------------------------------------------

  _signature(payload) {
    return createHmac('sha256', String(this.adapter.clusterSecret))
      .update(String(payload))
      .digest('hex');
  }

  _maybeSignPayload(payload) {
    if (!this.adapter.clusterSecret || !this.adapter.signPackets) {
      return payload;
    }

    const body = String(payload);

    return JSON.stringify({
      v: 1,
      t: SIGNED_ENVELOPE_TYPE,
      alg: 'hmac-sha256',
      sig: this._signature(body),
      payload: body
    });
  }

  _maybeUnsignPayload(raw) {
    if (!this.adapter.clusterSecret) {
      if (this.adapter.requireSignedPackets) {
        return {
          ok: false,
          error: new Error('Signed Redis cluster packets are required.')
        };
      }

      return {
        ok: true,
        payload: raw
      };
    }

    let envelope;

    try {
      envelope = JSON.parse(raw);
    } catch {
      if (this.adapter.requireSignedPackets) {
        return {
          ok: false,
          error: new Error('Signed Redis cluster envelope is required.')
        };
      }

      return {
        ok: true,
        payload: raw
      };
    }

    if (!isPlainObject(envelope) || envelope.t !== SIGNED_ENVELOPE_TYPE) {
      if (this.adapter.requireSignedPackets) {
        return {
          ok: false,
          error: new Error('Invalid signed Redis cluster envelope.')
        };
      }

      return {
        ok: true,
        payload: raw
      };
    }

    if (typeof envelope.payload !== 'string' || typeof envelope.sig !== 'string') {
      return {
        ok: false,
        error: new Error('Signed Redis cluster envelope has invalid fields.')
      };
    }

    const expected = this._signature(envelope.payload);

    if (!safeCompareHex(expected, envelope.sig)) {
      return {
        ok: false,
        error: new Error('Signed Redis cluster packet signature mismatch.')
      };
    }

    return {
      ok: true,
      payload: envelope.payload
    };
  }

  _dedupeKey(raw) {
    const s = String(raw);

    if (s.length <= 768) return s;

    return `${s.length}:${s.slice(0, 384)}:${s.slice(-384)}`;
  }

  _isDuplicate(raw) {
    const ts = now();
    const key = this._dedupeKey(raw);

    this._sweepDedupe(ts);

    if (this._seen.has(key)) {
      return true;
    }

    this._seen.set(key, ts);

    while (this._seen.size > this.adapter.dedupeMax) {
      const first = this._seen.keys().next().value;
      this._seen.delete(first);
    }

    return false;
  }

  _sweepDedupe(ts = now()) {
    if (ts - this._seenSweepAt < this.adapter.dedupeTtlMs) return;

    this._seenSweepAt = ts;

    const cutoff = ts - this.adapter.dedupeTtlMs;

    for (const [key, seenAt] of this._seen) {
      if (seenAt < cutoff) this._seen.delete(key);
    }
  }

  // ---------------------------------------------------------------------------
  // Observability
  // ---------------------------------------------------------------------------

  snapshot(options = {}) {
    const base = typeof super.snapshot === 'function'
      ? super.snapshot(options)
      : {
          namespace: this.namespace,
          rooms: Object.fromEntries(
            Array.from(this.rooms || new Map()).map(([room, set]) => [room, { size: set.size }])
          )
        };

    return {
      ...base,
      adapter: 'RedisClusterAdapter',
      version: REDIS_CLUSTER_ADAPTER_VERSION,
      serverId: this.serverId,
      namespace: this.namespace,
      channel: this.channel,
      ready: this.ready,
      redis: {
        pubReady: this._pubReady || clientLooksReady(this.pub),
        subReady: this._subReady || clientLooksReady(this.sub),
        subscribed: this._subscribed
      },
      queue: {
        messages: this.pendingPublishes,
        bytes: this._publishQueueBytes,
        maxMessages: this.adapter.maxQueueMessages,
        maxBytes: this.adapter.maxQueueBytes
      },
      cluster: {
        stats: { ...this.clusterStats },
        options: {
          publishLocal: this.adapter.publishLocal,
          publishRemote: this.adapter.publishRemote,
          queueWhenNotReady: this.adapter.queueWhenNotReady,
          channelPerNamespace: this.adapter.channelPerNamespace,
          acceptLegacyPackets: this.adapter.acceptLegacyPackets,
          signedPackets: !!this.adapter.clusterSecret,
          requireSignedPackets: this.adapter.requireSignedPackets,
          dedupe: this.adapter.dedupe
        }
      },
      at: now()
    };
  }

  metrics() {
    const roomMetrics = typeof super.metrics === 'function'
      ? super.metrics()
      : Object.create(null);

    return {
      ...roomMetrics,
      adapter: 'RedisClusterAdapter',
      version: REDIS_CLUSTER_ADAPTER_VERSION,
      serverId: this.serverId,
      namespace: this.namespace,
      channel: this.channel,
      ready: this.ready,
      redisPubReady: this._pubReady || clientLooksReady(this.pub),
      redisSubReady: this._subReady || clientLooksReady(this.sub),
      redisSubscribed: this._subscribed,
      publishQueueMessages: this.pendingPublishes,
      publishQueueBytes: this._publishQueueBytes,
      ...this.clusterStats
    };
  }

  prometheus(prefix = 'rawnode_ws_redis_adapter') {
    const m = this.metrics();
    const labels = `{namespace="${String(this.namespace).replace(/"/g, '\\"')}",server="${String(this.serverId).replace(/"/g, '\\"')}"}`;

    return [
      `# TYPE ${prefix}_ready gauge`,
      `${prefix}_ready${labels} ${this.ready ? 1 : 0}`,

      `# TYPE ${prefix}_publish_queue_messages gauge`,
      `${prefix}_publish_queue_messages${labels} ${m.publishQueueMessages}`,

      `# TYPE ${prefix}_publish_queue_bytes gauge`,
      `${prefix}_publish_queue_bytes${labels} ${m.publishQueueBytes}`,

      `# TYPE ${prefix}_local_broadcasts_total counter`,
      `${prefix}_local_broadcasts_total${labels} ${m.localBroadcasts}`,

      `# TYPE ${prefix}_remote_publishes_total counter`,
      `${prefix}_remote_publishes_total${labels} ${m.remotePublishes}`,

      `# TYPE ${prefix}_remote_receives_total counter`,
      `${prefix}_remote_receives_total${labels} ${m.remoteReceives}`,

      `# TYPE ${prefix}_remote_applied_total counter`,
      `${prefix}_remote_applied_total${labels} ${m.remoteApplied}`,

      `# TYPE ${prefix}_remote_ignored_total counter`,
      `${prefix}_remote_ignored_total${labels} ${m.remoteIgnored}`,

      `# TYPE ${prefix}_publish_errors_total counter`,
      `${prefix}_publish_errors_total${labels} ${m.publishErrors}`,

      `# TYPE ${prefix}_redis_errors_total counter`,
      `${prefix}_redis_errors_total${labels} ${m.redisErrors}`,

      `# TYPE ${prefix}_bytes_in_total counter`,
      `${prefix}_bytes_in_total${labels} ${m.bytesIn}`,

      `# TYPE ${prefix}_bytes_out_total counter`,
      `${prefix}_bytes_out_total${labels} ${m.bytesOut}`
    ].join('\n') + '\n';
  }

  health() {
    const redisReady = this._canPublish() && (this._subscribed || this._subReady || this._ready);
    const queuePressure = this.adapter.maxQueueMessages > 0
      ? this.pendingPublishes / this.adapter.maxQueueMessages
      : 0;

    return {
      ok: !this._closed && redisReady && queuePressure < 0.90,
      degraded: !redisReady || queuePressure >= 0.50,
      closed: this._closed,
      namespace: this.namespace,
      channel: this.channel,
      redisReady,
      queuePressure,
      pendingPublishes: this.pendingPublishes,
      publishErrors: this.clusterStats.publishErrors,
      redisErrors: this.clusterStats.redisErrors,
      at: now()
    };
  }

  _metric(name, value = 1, tags = {}) {
    const metrics = this.adapter.metrics;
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
      // metrics must never affect realtime delivery
    }
  }

  _emitCluster(event, payload = {}) {
    if (!this.adapter.observable) return;

    const body = {
      adapter: this,
      serverId: this.serverId,
      namespace: this.namespace,
      channel: this.channel,
      ...payload
    };

    try {
      super.emit(event, body);
      super.emit('*', event, body);
    } catch {
      // observers must never affect realtime delivery
    }

    try {
      if (this.adapter.events && typeof this.adapter.events.emit === 'function') {
        this.adapter.events.emit(`ws:redis:${event}`, body);
      }
    } catch {
      // external event bridge must never affect realtime delivery
    }

    const hook = this.adapter.hooks?.[event];

    if (typeof hook === 'function') {
      try {
        hook(body, this);
      } catch (error) {
        this._handleError(error, `hook:${event}`);
      }
    }
  }

  _handleError(error, phase, extra = {}) {
    this.clusterStats.redisErrors++;
    this.clusterStats.lastErrorAt = now();

    if (String(phase || '').includes('publish')) {
      this.clusterStats.publishErrors++;
    }

    this._metric('rawnode.ws.redis.error', 1, {
      namespace: this.namespace,
      channel: this.channel,
      phase: String(phase || 'unknown')
    });

    if (this.adapter.debug && this.adapter.logger) {
      try {
        this.adapter.logger.error?.('[RawNode RedisClusterAdapter]', error, {
          phase,
          namespace: this.namespace,
          channel: this.channel,
          ...extra
        });
      } catch {
        // ignore logger failures
      }
    }

    this._emitCluster('cluster:error', {
      error,
      message: error?.message || String(error),
      code: error?.code || null,
      phase,
      ...extra,
      at: this.clusterStats.lastErrorAt
    });
  }

  // ---------------------------------------------------------------------------
  // Shutdown
  // ---------------------------------------------------------------------------

  close() {
    if (this._closed) return this;

    this._closed = true;
    this.clusterStats.closedAt = now();

    for (const [target, event, handler] of this._clientListeners.splice(0)) {
      removeListener(target, event, handler);
    }

    this._publishQueue = [];
    this._publishQueueOffset = 0;
    this._publishQueueBytes = 0;
    this._seen.clear();

    if (this.adapter.closeClients) {
      this._closeClient(this.pub, this._ownsPub);
      this._closeClient(this.sub, this._ownsSub);
    }

    this._ready = false;
    this._pubReady = false;
    this._subReady = false;
    this._subscribed = false;

    this._emitCluster('close', {
      at: this.clusterStats.closedAt
    });

    return this;
  }

  destroy() {
    return this.close();
  }

  _closeClient(client, owned) {
    if (!client || !owned) return;

    try {
      if (typeof client.quit === 'function') {
        callMaybePromise(client.quit(), (error) => this._handleError(error, 'redis:quit'));
        return;
      }

      if (typeof client.disconnect === 'function') {
        client.disconnect();
        return;
      }

      if (typeof client.close === 'function') {
        client.close();
      }
    } catch (error) {
      this._handleError(error, 'redis:close');
    }
  }
}

export function createRedisClusterAdapter(redisOptions = {}, prefix = DEFAULT_PREFIX, meta = {}) {
  return new RedisClusterAdapter(redisOptions, prefix, meta);
}

export default RedisClusterAdapter;
