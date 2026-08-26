'use strict';
// src/ws/client/DeterministicRTCClient.js

import { RawSocketClient } from './RawSocketClient.js';

/**
 * RawNode DeterministicRTCClient
 * ---------------------------------------------------------------------------
 * First-class RawNode WebRTC client.
 *
 * Goals:
 * - deterministic mesh negotiation
 * - RawNode WebSocket signaling
 * - canonical rtc:* signaling with __rtc:* legacy compatibility
 * - DataChannel-first delivery
 * - optional WebSocket relay fallback
 * - optional media tracks / screen sharing helpers
 * - WebRTC-native access where practical
 * - bounded queues and metrics
 * - browser-safe, zero external dependencies
 *
 * Compatibility distinction:
 * - Native API compatibility: familiar WebRTC concepts and escape hatches.
 * - Behavioral compatibility: follows browser WebRTC behavior; browsers still
 *   control ICE, DTLS, SCTP, permissions, codecs, and NAT behavior.
 * - RawNode protocol compatibility: uses RawNode signaling events and
 *   RawNode RawSocketClient, not Socket.IO / Engine.IO wire protocol.
 */

export const DETERMINISTIC_RTC_CLIENT_VERSION = '2.0.0';

export const RTC_TOPOLOGIES = Object.freeze({
  MESH: 'mesh',
  SFU: 'sfu',
  MCU: 'mcu',
  RELAY: 'relay'
});

export const RTC_EVENTS = Object.freeze({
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

  JOINED: 'rtc:joined',
  PEERS: 'rtc:peers',
  PEER_JOINED: 'rtc:peer-joined',
  PEER_LEFT: 'rtc:peer-left',
  SESSION_EXPIRED: 'rtc:session-expired',
  ERROR: 'rtc:error'
});

export const RTC_LEGACY_EVENTS = Object.freeze({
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
  '__rtc:room-state': RTC_EVENTS.ROOM_STATE,

  '__rtc:joined': RTC_EVENTS.JOINED,
  '__rtc:peers': RTC_EVENTS.PEERS,
  '__rtc:peer:join': RTC_EVENTS.PEER_JOINED,
  '__rtc:peer:leave': RTC_EVENTS.PEER_LEFT,
  '__rtc:peer-joined': RTC_EVENTS.PEER_JOINED,
  '__rtc:peer-left': RTC_EVENTS.PEER_LEFT,
  '__rtc:error': RTC_EVENTS.ERROR
});

export const RTC_CLIENT_STATE = Object.freeze({
  IDLE: 'idle',
  SIGNALING: 'signaling',
  JOINING: 'joining',
  JOINED: 'joined',
  LEAVING: 'leaving',
  CLOSED: 'closed'
});

const DEFAULT_MAX_MESSAGE_BYTES = 1024 * 1024;
const DEFAULT_MAX_PEER_QUEUE_MESSAGES = 256;
const DEFAULT_MAX_PEER_QUEUE_BYTES = 1024 * 1024;

function now() {
  return Date.now();
}

function isFn(value) {
  return typeof value === 'function';
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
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
  if (value == null) return 0;
  if (typeof value === 'string') return stringByteLength(value);
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;

  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return value.size;
  }

  try {
    return stringByteLength(JSON.stringify(value));
  } catch {
    return stringByteLength(String(value));
  }
}

function stringByteLength(value) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(String(value)).length;
  }

  try {
    return unescape(encodeURIComponent(String(value))).length;
  } catch {
    return String(value).length * 2;
  }
}

function safeJson(value) {
  try {
    return JSON.stringify(value, (_key, item) => {
      if (typeof item === 'bigint') return item.toString();
      return item;
    });
  } catch {
    return null;
  }
}

function safeParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isBinary(value) {
  return value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    (typeof Blob !== 'undefined' && value instanceof Blob);
}

function comparePeerIds(a, b) {
  return String(a).localeCompare(String(b));
}

function deterministicRole(selfPeerId, otherPeerId) {
  const cmp = comparePeerIds(selfPeerId, otherPeerId);

  return {
    polite: cmp > 0,
    shouldOffer: cmp < 0
  };
}

function clonePublic(value) {
  if (value == null) return value;

  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function normalizePeerId(value) {
  const peerId = String(value ?? '').trim();
  return peerId || null;
}

function normalizePeerInfo(input) {
  if (typeof input === 'string') {
    return {
      peerId: input,
      meta: null,
      role: null
    };
  }

  if (!input || typeof input !== 'object') {
    return {
      peerId: null,
      meta: null,
      role: null
    };
  }

  return {
    peerId: normalizePeerId(input.peerId || input.id || input.sid),
    meta: input.meta ?? null,
    role: input.role || null,
    shouldOffer: input.shouldOffer,
    polite: input.polite
  };
}

function normalizeDescription(value) {
  if (!value) return null;

  if (value.type && value.sdp) {
    return {
      type: value.type,
      sdp: value.sdp
    };
  }

  if (value.description) return normalizeDescription(value.description);
  if (value.sdp) return normalizeDescription(value.sdp);

  return null;
}

function normalizeCandidate(value) {
  if (!value) return null;

  if (value.candidate || value.sdpMid || value.sdpMLineIndex !== undefined) {
    return value;
  }

  if (value.candidate === null) return null;

  return null;
}

function makeError(code, message, details = null) {
  const error = new Error(message || code || 'DeterministicRTCClient error');
  error.name = 'DeterministicRTCClientError';
  error.code = code || 'RTC_CLIENT_ERROR';
  error.details = details;
  return error;
}

function resolveMaybe(value, ctx = null) {
  if (isFn(value)) return value(ctx);
  return value;
}

function eventVariants(event) {
  const variants = new Set([event]);

  for (const [legacy, canonical] of Object.entries(RTC_LEGACY_EVENTS)) {
    if (canonical === event) variants.add(legacy);
  }

  return Array.from(variants);
}

function legacyFor(event) {
  for (const [legacy, canonical] of Object.entries(RTC_LEGACY_EVENTS)) {
    if (canonical === event) return legacy;
  }

  return event;
}

function canonicalEvent(event) {
  return RTC_LEGACY_EVENTS[event] || event;
}

class TinyEmitter {
  constructor() {
    this._events = new Map();
    this._any = new Set();
  }

  on(event, fn) {
    if (!isFn(fn)) return this;

    const key = String(event);
    const list = this._events.get(key) || [];
    list.push(fn);
    this._events.set(key, list);

    return this;
  }

  once(event, fn) {
    if (!isFn(fn)) return this;

    const wrap = (...args) => {
      this.off(event, wrap);
      fn(...args);
    };

    wrap._raw = fn;

    return this.on(event, wrap);
  }

  off(event, fn) {
    const key = String(event);

    if (!this._events.has(key)) return this;

    if (!fn) {
      this._events.delete(key);
      return this;
    }

    const list = this._events.get(key) || [];
    this._events.set(key, list.filter((item) => item !== fn && item._raw !== fn));

    return this;
  }

  onAny(fn) {
    if (isFn(fn)) this._any.add(fn);
    return this;
  }

  offAny(fn) {
    this._any.delete(fn);
    return this;
  }

  removeAllListeners(event = null) {
    if (event == null) this._events.clear();
    else this._events.delete(String(event));

    return this;
  }

  emitLocal(event, ...args) {
    const key = String(event);
    const list = this._events.get(key) || [];

    for (const fn of Array.from(list)) {
      try {
        fn(...args);
      } catch {
        // listener failures must not break RTC runtime
      }
    }

    for (const fn of Array.from(this._any)) {
      try {
        fn(key, ...args);
      } catch {
        // ignore
      }
    }

    return list.length > 0;
  }
}

export class DeterministicRTCClient extends TinyEmitter {
  constructor(wsUrl, options = {}) {
    super();

    this.url = wsUrl;

    this.options = {
      room: 'default',
      meta: null,
      peerId: null,

      topology: RTC_TOPOLOGIES.MESH,

      /**
       * Signaling:
       * - canonical uses rtc:*.
       * - legacy uses __rtc:*.
       */
      eventMode: 'canonical', // canonical | legacy
      legacyInbound: true,

      signal: {},
      signalClient: null,

      rtc: {},
      iceServers: null,

      dataChannel: {
        label: 'rawnode',
        ordered: true
      },

      dcBinaryType: 'arraybuffer',

      createDataChannel: true,
      autoNegotiation: true,

      relayFallback: true,
      relayEvent: '__rtc:relay',

      joinTimeoutMs: 15_000,
      signalTimeoutMs: 15_000,

      maxMessageBytes: DEFAULT_MAX_MESSAGE_BYTES,
      maxPeerQueueMessages: DEFAULT_MAX_PEER_QUEUE_MESSAGES,
      maxPeerQueueBytes: DEFAULT_MAX_PEER_QUEUE_BYTES,
      queueWhenDataChannelClosed: true,

      rejoinOnReconnect: true,

      statsIntervalMs: 0,

      RTCPeerConnection: null,
      RTCIceCandidate: null,
      RTCSessionDescription: null,

      debug: false,
      onDebug: null,
      onError: null,
      onMetric: null,

      ...options
    };

    this.signal = this.options.signalClient instanceof RawSocketClient
      ? this.options.signalClient
      : new RawSocketClient(wsUrl, {
          autoConnect: true,
          ...(this.options.signal || {})
        });

    this.peerId = normalizePeerId(this.options.peerId);
    this.room = this.options.room;

    this.state = RTC_CLIENT_STATE.IDLE;
    this.joined = false;
    this.closed = false;

    this.sessionId = null;
    this.topology = this.options.topology;
    this.iceServers = Array.isArray(this.options.iceServers)
      ? this.options.iceServers
      : [];

    this.peers = new Map();

    this.localStreams = new Set();
    this.localTracks = new Set();
    this.screenStream = null;

    this._hello = null;
    this._joinResult = null;
    this._statsTimer = null;

    this._metrics = {
      joins: 0,
      leaves: 0,

      peersCreated: 0,
      peersDropped: 0,
      peerJoins: 0,
      peerLeaves: 0,

      offersSent: 0,
      offersReceived: 0,
      answersSent: 0,
      answersReceived: 0,
      iceSent: 0,
      iceReceived: 0,

      dcOpen: 0,
      dcClose: 0,
      dcMessagesIn: 0,
      dcMessagesOut: 0,
      dcBytesIn: 0,
      dcBytesOut: 0,

      relaysOut: 0,
      relaysIn: 0,

      queued: 0,
      queueDropped: 0,

      tracksAdded: 0,
      tracksReceived: 0,

      renegotiations: 0,
      collisions: 0,
      ignoredOffers: 0,

      errors: 0
    };

    this._bindSignal();
    this._startStatsTimer();
  }

  // ---------------------------------------------------------------------------
  // Environment
  // ---------------------------------------------------------------------------

  get RTCPeerConnection() {
    return this.options.RTCPeerConnection ||
      (typeof globalThis !== 'undefined' ? globalThis.RTCPeerConnection : null);
  }

  get RTCIceCandidate() {
    return this.options.RTCIceCandidate ||
      (typeof globalThis !== 'undefined' ? globalThis.RTCIceCandidate : null);
  }

  get RTCSessionDescription() {
    return this.options.RTCSessionDescription ||
      (typeof globalThis !== 'undefined' ? globalThis.RTCSessionDescription : null);
  }

  get connected() {
    return this.joined && !this.closed;
  }

  get size() {
    return this.peers.size;
  }

  // ---------------------------------------------------------------------------
  // Legacy callback helpers
  // ---------------------------------------------------------------------------

  onMessage(fn) {
    if (isFn(fn)) this.on('message', fn);
    return () => this.off('message', fn);
  }

  onPeerJoin(fn) {
    if (isFn(fn)) this.on('peer:join', fn);
    return () => this.off('peer:join', fn);
  }

  onPeerLeave(fn) {
    if (isFn(fn)) this.on('peer:leave', fn);
    return () => this.off('peer:leave', fn);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  connect() {
    this.signal.connect?.();
    return this;
  }

  async join(options = {}) {
    if (this.closed) {
      throw makeError('CLIENT_CLOSED', 'RTC client is closed.');
    }

    const room = options.room || this.options.room;
    const meta = options.meta !== undefined ? options.meta : this.options.meta;

    this.state = RTC_CLIENT_STATE.JOINING;

    const payload = {
      room,
      peerId: options.peerId || this.peerId || this.options.peerId || undefined,
      meta,
      topology: options.topology || this.options.topology,
      capabilities: this.capabilities()
    };

    const joinRes = await this._signalAck(RTC_EVENTS.JOIN, payload, {
      timeoutMs: options.timeoutMs || this.options.joinTimeoutMs
    });

    if (!joinRes || joinRes.ok === false) {
      this.state = RTC_CLIENT_STATE.IDLE;
      throw makeError(
        joinRes?.code || 'RTC_JOIN_FAILED',
        joinRes?.message || joinRes?.error || 'RTC join failed.',
        joinRes || null
      );
    }

    this.peerId = normalizePeerId(joinRes.peerId || payload.peerId);
    this.room = joinRes.room || room;
    this.sessionId = joinRes.sessionId || joinRes.session || null;
    this.topology = joinRes.topology || this.options.topology;
    this.iceServers = Array.isArray(this.options.iceServers)
      ? this.options.iceServers
      : (Array.isArray(joinRes.iceServers) ? joinRes.iceServers : []);

    this._joinResult = joinRes;
    this.joined = true;
    this.state = RTC_CLIENT_STATE.JOINED;
    this.closed = false;

    this._metrics.joins++;
    this._metric('rtc.client.join', 1, { room: this.room });

    this.emitLocal('join', joinRes);
    this.emitLocal('joined', joinRes);

    const peers = Array.isArray(joinRes.peers)
      ? joinRes.peers
      : [];

    for (const peer of peers) {
      await this._ensurePeer(peer);
    }

    return joinRes;
  }

  async leave(reason = 'leave') {
    if (!this.joined && this.closed) return this;

    this.state = RTC_CLIENT_STATE.LEAVING;

    try {
      await this._signalAck(RTC_EVENTS.LEAVE, {
        room: this.room,
        peerId: this.peerId,
        reason
      }, {
        timeoutMs: this.options.signalTimeoutMs,
        optional: true
      });
    } catch {
      // leave should be best-effort
    }

    for (const peerId of Array.from(this.peers.keys())) {
      this._dropPeer(peerId, reason);
    }

    this.joined = false;
    this.state = RTC_CLIENT_STATE.IDLE;
    this._metrics.leaves++;

    this.emitLocal('leave', { room: this.room, reason });
    this.emitLocal('left', { room: this.room, reason });

    return this;
  }

  async close(reason = 'close') {
    if (this.closed) return this;

    this.closed = true;

    await this.leave(reason);

    this._stopStatsTimer();

    try {
      this.signal.off?.('connect', this._onSignalConnect);
      this.signal.off?.('disconnect', this._onSignalDisconnect);
    } catch {
      // ignore
    }

    this.signal.disconnect?.(1000, 'RTC client closed');

    this.state = RTC_CLIENT_STATE.CLOSED;

    this.emitLocal('close', {
      reason,
      at: now()
    });

    return this;
  }

  destroy() {
    return this.close('destroy');
  }

  // ---------------------------------------------------------------------------
  // Data send API
  // ---------------------------------------------------------------------------

  async sendTo(peerId, event, data, options = {}) {
    const id = normalizePeerId(peerId);
    if (!id) return false;

    const peer = await this._ensurePeer(id);

    const transport = options.transport || 'auto';

    if (
      transport !== 'relay' &&
      peer.dc &&
      peer.dc.readyState === 'open'
    ) {
      return this._sendDataChannel(peer, event, data, options);
    }

    if (transport === 'dc') {
      return this._queuePeerMessage(peer, event, data, options);
    }

    if (this.options.relayFallback && options.relay !== false) {
      return this._sendRelay(id, event, data, options);
    }

    return this._queuePeerMessage(peer, event, data, options);
  }

  async broadcast(event, data, options = {}) {
    const results = [];

    for (const peerId of this.peers.keys()) {
      results.push({
        peerId,
        ok: await this.sendTo(peerId, event, data, options)
      });
    }

    return results;
  }

  async send(event, data, options = {}) {
    return this.broadcast(event, data, options);
  }

  async sendRawTo(peerId, data, options = {}) {
    const id = normalizePeerId(peerId);
    if (!id) return false;

    const peer = await this._ensurePeer(id);

    if (peer.dc && peer.dc.readyState === 'open') {
      try {
        peer.dc.send(data);
        peer.stats.bytesOut += byteLength(data);
        this._metrics.dcBytesOut += byteLength(data);
        return true;
      } catch (error) {
        this._handleError(error, { phase: 'sendRawTo', peerId: id });
        return false;
      }
    }

    return this._queuePeerMessage(peer, '__raw__', data, {
      ...options,
      raw: true
    });
  }

  _sendDataChannel(peer, event, data, options = {}) {
    let payload;

    if (options.raw === true) {
      payload = data;
    } else {
      payload = safeJson([event, data, {
        from: this.peerId,
        to: peer.peerId,
        room: this.room,
        at: now(),
        meta: options.meta ?? null
      }]);

      if (payload === null) {
        this._handleError(makeError('RTC_ENCODE_FAILED', 'Failed to encode DataChannel payload.'), {
          peerId: peer.peerId,
          event
        });
        return false;
      }
    }

    const bytes = byteLength(payload);

    if (bytes > this.options.maxMessageBytes) {
      this._handleError(makeError('RTC_MESSAGE_TOO_LARGE', `RTC message exceeds ${this.options.maxMessageBytes} bytes.`), {
        peerId: peer.peerId,
        event,
        bytes
      });
      return false;
    }

    try {
      peer.dc.send(payload);
    } catch (error) {
      this._handleError(error, {
        phase: 'datachannel:send',
        peerId: peer.peerId,
        event
      });

      return false;
    }

    peer.stats.messagesOut++;
    peer.stats.bytesOut += bytes;

    this._metrics.dcMessagesOut++;
    this._metrics.dcBytesOut += bytes;

    this._metric('rtc.client.dc.out', 1, {
      peerId: peer.peerId,
      event: String(event)
    });

    return true;
  }

  _sendRelay(peerId, event, data, options = {}) {
    const payload = {
      room: this.room,
      to: peerId,
      from: this.peerId,
      event,
      data,
      meta: options.meta ?? null
    };

    const relayEvent = options.relayEvent || this.options.relayEvent || '__rtc:relay';

    this._emitSignalRaw(relayEvent, payload);

    this._metrics.relaysOut++;
    this._metric('rtc.client.relay.out', 1, {
      peerId,
      event: String(event)
    });

    return true;
  }

  _queuePeerMessage(peer, event, data, options = {}) {
    if (options.queue === false || this.options.queueWhenDataChannelClosed === false) {
      this._metrics.queueDropped++;
      return false;
    }

    const approx = byteLength(data) + byteLength(event);

    if (
      peer.queue.length >= this.options.maxPeerQueueMessages ||
      peer.queueBytes + approx > this.options.maxPeerQueueBytes
    ) {
      const dropped = peer.queue.shift();

      if (dropped) {
        peer.queueBytes = Math.max(0, peer.queueBytes - dropped.bytes);
      }

      this._metrics.queueDropped++;
    }

    peer.queue.push({
      event,
      data,
      options,
      bytes: approx,
      at: now()
    });

    peer.queueBytes += approx;
    peer.stats.queued++;
    this._metrics.queued++;

    return false;
  }

  _flushPeerQueue(peer) {
    if (!peer.dc || peer.dc.readyState !== 'open') return 0;

    let sent = 0;

    while (peer.queue.length > 0) {
      const item = peer.queue.shift();
      peer.queueBytes = Math.max(0, peer.queueBytes - item.bytes);

      if (this._sendDataChannel(peer, item.event, item.data, item.options)) {
        sent++;
      }
    }

    if (sent) {
      this.emitLocal('peer:queue:flush', peer.peerId, sent);
    }

    return sent;
  }

  // ---------------------------------------------------------------------------
  // Peer lifecycle
  // ---------------------------------------------------------------------------

  async _ensurePeer(peerInput, options = {}) {
    const info = normalizePeerInfo(peerInput);
    const peerId = info.peerId;

    if (!peerId || peerId === this.peerId) {
      return null;
    }

    if (this.peers.has(peerId)) {
      const existing = this.peers.get(peerId);

      if (info.meta !== undefined) existing.meta = info.meta;
      return existing;
    }

    if (!this.RTCPeerConnection) {
      throw makeError('NO_RTCPeerConnection', 'RTCPeerConnection is not available in this environment.');
    }

    const role = deterministicRole(this.peerId, peerId);

    if (typeof info.polite === 'boolean') role.polite = info.polite;
    if (typeof info.shouldOffer === 'boolean') role.shouldOffer = info.shouldOffer;

    const pc = new this.RTCPeerConnection({
      iceServers: this.iceServers,
      ...(this.options.rtc || {})
    });

    const peer = {
      peerId,
      meta: info.meta ?? null,

      pc,
      dc: null,

      polite: role.polite,
      shouldOffer: role.shouldOffer,

      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,

      ready: false,
      state: 'new',
      createdAt: now(),
      updatedAt: now(),

      pendingCandidates: [],
      queue: [],
      queueBytes: 0,

      senders: new Set(),

      stats: {
        offersSent: 0,
        offersReceived: 0,
        answersSent: 0,
        answersReceived: 0,
        iceSent: 0,
        iceReceived: 0,
        messagesIn: 0,
        messagesOut: 0,
        bytesIn: 0,
        bytesOut: 0,
        queued: 0,
        errors: 0
      }
    };

    this.peers.set(peerId, peer);
    this._metrics.peersCreated++;

    this._wirePeer(peer);

    for (const stream of this.localStreams) {
      for (const track of stream.getTracks()) {
        this._addTrackToPeer(peer, track, stream);
      }
    }

    for (const track of this.localTracks) {
      this._addTrackToPeer(peer, track, null);
    }

    if (
      this.options.createDataChannel !== false &&
      role.shouldOffer &&
      options.passive !== true
    ) {
      this._createDataChannel(peer);
      await this._negotiate(peer);
    }

    this.emitLocal('peer:create', peerId, this.publicPeer(peer));

    return peer;
  }

  _dropPeer(peerId, reason = 'drop') {
    const peer = this.peers.get(peerId);
    if (!peer) return false;

    this.peers.delete(peerId);

    try {
      if (peer.dc && peer.dc.readyState !== 'closed') {
        peer.dc.close();
      }
    } catch {}

    try {
      peer.pc.close();
    } catch {}

    peer.ready = false;
    peer.state = 'closed';

    this._metrics.peersDropped++;

    this.emitLocal('peer:drop', peerId, reason);
    this.emitLocal('peer:leave', peerId, reason);

    return true;
  }

  publicPeer(peer) {
    if (!peer) return null;

    return {
      peerId: peer.peerId,
      meta: clonePublic(peer.meta),
      polite: peer.polite,
      shouldOffer: peer.shouldOffer,
      ready: peer.ready,
      state: peer.state,
      pcState: peer.pc?.connectionState || null,
      iceState: peer.pc?.iceConnectionState || null,
      signalingState: peer.pc?.signalingState || null,
      dataChannelState: peer.dc?.readyState || null,
      queued: peer.queue.length,
      queueBytes: peer.queueBytes,
      stats: { ...peer.stats }
    };
  }

  // ---------------------------------------------------------------------------
  // Peer wiring / negotiation
  // ---------------------------------------------------------------------------

  _wirePeer(peer) {
    const pc = peer.pc;

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;

      peer.stats.iceSent++;
      this._metrics.iceSent++;

      this._emitSignal(RTC_EVENTS.ICE, {
        to: peer.peerId,
        candidate: event.candidate
      });
    };

    pc.ondatachannel = (event) => {
      this._wireDataChannel(peer, event.channel);
    };

    pc.ontrack = (event) => {
      this._metrics.tracksReceived++;

      this.emitLocal('track', {
        peerId: peer.peerId,
        track: event.track,
        streams: event.streams,
        transceiver: event.transceiver,
        receiver: event.receiver
      });

      this.emitLocal('peer:track', peer.peerId, event.track, event);
    };

    pc.onconnectionstatechange = () => {
      peer.state = pc.connectionState || peer.state;
      peer.updatedAt = now();

      this.emitLocal('peer:state', peer.peerId, {
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        signalingState: pc.signalingState
      });

      if (pc.connectionState === 'failed') {
        this.emitLocal('peer:failed', peer.peerId);
      }

      if (pc.connectionState === 'closed') {
        this._dropPeer(peer.peerId, 'pc-closed');
      }
    };

    pc.oniceconnectionstatechange = () => {
      this.emitLocal('peer:ice-state', peer.peerId, pc.iceConnectionState);

      if (pc.iceConnectionState === 'failed') {
        this._restartIce(peer.peerId).catch((error) => {
          this._handleError(error, {
            phase: 'restartIce',
            peerId: peer.peerId
          });
        });
      }
    };

    pc.onsignalingstatechange = () => {
      this.emitLocal('peer:signaling-state', peer.peerId, pc.signalingState);
    };

    pc.onnegotiationneeded = () => {
      if (this.options.autoNegotiation === false) return;

      this._negotiate(peer).catch((error) => {
        this._handleError(error, {
          phase: 'negotiationneeded',
          peerId: peer.peerId
        });
      });
    };
  }

  _createDataChannel(peer) {
    if (peer.dc && peer.dc.readyState !== 'closed') return peer.dc;

    const cfg = {
      ...(this.options.dataChannel || {})
    };

    const label = cfg.label || 'rawnode';
    delete cfg.label;

    const dc = peer.pc.createDataChannel(label, cfg);
    this._wireDataChannel(peer, dc);

    return dc;
  }

  _wireDataChannel(peer, dc) {
    peer.dc = dc;

    try {
      dc.binaryType = this.options.dcBinaryType || 'arraybuffer';
    } catch {}

    dc.onopen = () => {
      peer.ready = true;
      peer.updatedAt = now();

      this._metrics.dcOpen++;

      this.emitLocal('peer:open', peer.peerId);
      this.emitLocal('peer:ready', peer.peerId);

      this._flushPeerQueue(peer);
    };

    dc.onclose = () => {
      peer.ready = false;
      peer.updatedAt = now();

      this._metrics.dcClose++;

      this.emitLocal('peer:dc:close', peer.peerId);
    };

    dc.onerror = (event) => {
      peer.stats.errors++;

      this._handleError(event?.error || event, {
        phase: 'datachannel:error',
        peerId: peer.peerId
      });
    };

    dc.onmessage = (event) => {
      this._handleDataChannelMessage(peer, event.data);
    };
  }

  async _negotiate(peer) {
    if (!peer || peer.makingOffer || this.closed) return;

    try {
      peer.makingOffer = true;

      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);

      peer.stats.offersSent++;
      this._metrics.offersSent++;
      this._metrics.renegotiations++;

      this._emitSignal(RTC_EVENTS.OFFER, {
        to: peer.peerId,
        description: peer.pc.localDescription,
        sdp: peer.pc.localDescription
      });
    } finally {
      peer.makingOffer = false;
    }
  }

  async _restartIce(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return false;

    if (typeof peer.pc.restartIce === 'function') {
      peer.pc.restartIce();
    }

    await this._negotiate(peer);

    return true;
  }

  // ---------------------------------------------------------------------------
  // Signaling handlers
  // ---------------------------------------------------------------------------

  _bindSignal() {
    this._onSignalConnect = () => {
      this.emitLocal('signal:connect');

      if (this.joined && this.options.rejoinOnReconnect) {
        this.join({
          room: this.room,
          peerId: this.peerId,
          meta: this.options.meta
        }).catch((error) => {
          this._handleError(error, { phase: 'rejoin' });
        });
      }
    };

    this._onSignalDisconnect = (event) => {
      this.emitLocal('signal:disconnect', event);
    };

    this.signal.on('connect', this._onSignalConnect);
    this.signal.on('disconnect', this._onSignalDisconnect);

    this.signal.on('__rn:hello', (hello) => {
      this._hello = hello;
      this.emitLocal('hello', hello);
    });

    this._bindRtcEvent(RTC_EVENTS.JOINED, (msg) => this._handleJoined(msg));
    this._bindRtcEvent(RTC_EVENTS.PEERS, (msg) => this._handlePeers(msg));
    this._bindRtcEvent(RTC_EVENTS.PEER_JOINED, (msg) => this._handlePeerJoined(msg));
    this._bindRtcEvent(RTC_EVENTS.PEER_LEFT, (msg) => this._handlePeerLeft(msg));

    this._bindRtcEvent(RTC_EVENTS.OFFER, (msg) => this._handleOffer(msg));
    this._bindRtcEvent(RTC_EVENTS.ANSWER, (msg) => this._handleAnswer(msg));
    this._bindRtcEvent(RTC_EVENTS.ICE, (msg) => this._handleIce(msg));

    this._bindRtcEvent(RTC_EVENTS.BYE, (msg) => this._handleBye(msg));
    this._bindRtcEvent(RTC_EVENTS.RENEGOTIATE, (msg) => this._handleRenegotiate(msg));
    this._bindRtcEvent(RTC_EVENTS.SESSION_EXPIRED, (msg) => this._handleSessionExpired(msg));
    this._bindRtcEvent(RTC_EVENTS.ERROR, (msg) => this._handleRtcError(msg));

    this._bindRtcEvent(RTC_EVENTS.TRANSPORT_HINT, (msg) => this._handleTransportHint(msg));

    /**
     * Backward-compatible relay data path from old clients/servers.
     */
    this.signal.on('__rtc:relay', (msg) => this._handleRelay(msg));
  }

  _bindRtcEvent(event, handler) {
    const variants = this.options.legacyInbound === false
      ? [event]
      : eventVariants(event);

    for (const name of variants) {
      this.signal.on(name, handler);
    }
  }

  _handleJoined(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.peerId && !this.peerId) this.peerId = msg.peerId;
    if (msg.sessionId) this.sessionId = msg.sessionId;
    if (Array.isArray(msg.iceServers) && !this.options.iceServers) this.iceServers = msg.iceServers;

    this.emitLocal('joined:event', msg);
  }

  async _handlePeers(msg) {
    const peers = Array.isArray(msg?.peers) ? msg.peers : [];

    for (const peer of peers) {
      await this._ensurePeer(peer);
    }

    this.emitLocal('peers', peers);
  }

  async _handlePeerJoined(msg) {
    const info = normalizePeerInfo(msg);
    const peerId = info.peerId;

    if (!peerId || peerId === this.peerId) return;

    this._metrics.peerJoins++;

    const peer = await this._ensurePeer(info);

    this.emitLocal('peer:join', peerId, msg);
    this.emitLocal('peer:joined', peerId, msg);
    this.emitLocal('peer', this.publicPeer(peer));

    /**
     * If this side is deterministic offerer, _ensurePeer() already created the
     * initial offer. If not, this peer waits for the offer.
     */
  }

  _handlePeerLeft(msg) {
    const peerId = normalizePeerId(msg?.peerId || msg?.from || msg?.id);
    if (!peerId) return;

    this._metrics.peerLeaves++;

    this._dropPeer(peerId, msg?.reason || 'peer-left');
  }

  async _handleOffer(msg) {
    const from = normalizePeerId(msg?.from || msg?.peerId);
    const description = normalizeDescription(msg?.description || msg?.sdp || msg);

    if (!from || !description) return;
    if (from === this.peerId) return;

    const peer = await this._ensurePeer({
      peerId: from,
      meta: msg?.meta
    }, {
      passive: true
    });

    if (!peer) return;

    this._metrics.offersReceived++;
    peer.stats.offersReceived++;

    const pc = peer.pc;
    const readyForOffer =
      !peer.makingOffer &&
      (pc.signalingState === 'stable' || peer.isSettingRemoteAnswerPending);

    const offerCollision = description.type === 'offer' && !readyForOffer;

    peer.ignoreOffer = !peer.polite && offerCollision;

    if (offerCollision) {
      this._metrics.collisions++;
      this.emitLocal('negotiation:collision', peer.peerId, {
        polite: peer.polite,
        ignored: peer.ignoreOffer
      });
    }

    if (peer.ignoreOffer) {
      this._metrics.ignoredOffers++;
      return;
    }

    try {
      peer.isSettingRemoteAnswerPending = description.type === 'answer';

      await pc.setRemoteDescription(this._wrapSessionDescription(description));

      peer.isSettingRemoteAnswerPending = false;

      await this._flushPendingCandidates(peer);

      if (description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        peer.stats.answersSent++;
        this._metrics.answersSent++;

        this._emitSignal(RTC_EVENTS.ANSWER, {
          to: peer.peerId,
          description: pc.localDescription,
          sdp: pc.localDescription
        });
      }
    } catch (error) {
      peer.isSettingRemoteAnswerPending = false;
      this._handleError(error, {
        phase: 'handleOffer',
        peerId: peer.peerId
      });
    }
  }

  async _handleAnswer(msg) {
    const from = normalizePeerId(msg?.from || msg?.peerId);
    const description = normalizeDescription(msg?.description || msg?.sdp || msg);

    if (!from || !description) return;

    const peer = this.peers.get(from);
    if (!peer) return;

    try {
      peer.stats.answersReceived++;
      this._metrics.answersReceived++;

      await peer.pc.setRemoteDescription(this._wrapSessionDescription(description));
      await this._flushPendingCandidates(peer);
    } catch (error) {
      this._handleError(error, {
        phase: 'handleAnswer',
        peerId: from
      });
    }
  }

  async _handleIce(msg) {
    const from = normalizePeerId(msg?.from || msg?.peerId);
    const rawCandidate = normalizeCandidate(msg?.candidate ?? msg);

    if (!from || !rawCandidate) return;

    const peer = await this._ensurePeer({
      peerId: from,
      meta: msg?.meta
    }, {
      passive: true
    });

    if (!peer || peer.ignoreOffer) return;

    peer.stats.iceReceived++;
    this._metrics.iceReceived++;

    const candidate = this._wrapIceCandidate(rawCandidate);

    if (!peer.pc.remoteDescription) {
      peer.pendingCandidates.push(candidate);
      return;
    }

    try {
      await peer.pc.addIceCandidate(candidate);
    } catch (error) {
      this._handleError(error, {
        phase: 'handleIce',
        peerId: from
      });
    }
  }

  _handleBye(msg) {
    const peerId = normalizePeerId(msg?.from || msg?.peerId);
    if (!peerId) return;

    this._dropPeer(peerId, msg?.reason || 'bye');
  }

  async _handleRenegotiate(msg) {
    const peerId = normalizePeerId(msg?.from || msg?.peerId);
    if (!peerId) return;

    const peer = await this._ensurePeer(peerId);
    if (!peer) return;

    if (peer.shouldOffer) {
      await this._negotiate(peer);
    }
  }

  _handleSessionExpired(msg) {
    this.emitLocal('session:expired', msg);

    if (this.options.rejoinOnReconnect !== false) {
      this.join({
        room: this.room,
        peerId: this.peerId,
        meta: this.options.meta
      }).catch((error) => {
        this._handleError(error, { phase: 'sessionExpired:rejoin' });
      });
    }
  }

  _handleRtcError(msg) {
    const error = makeError(msg?.code || 'RTC_SIGNAL_ERROR', msg?.message || msg?.error || 'RTC signaling error', msg);
    this._handleError(error, { phase: 'rtc:error' });
  }

  _handleTransportHint(msg) {
    this.emitLocal('transport:hint', msg);
  }

  _handleRelay(msg) {
    const from = normalizePeerId(msg?.from || msg?.peerId);
    const event = msg?.event || 'message';
    const data = msg?.data;

    this._metrics.relaysIn++;

    this.emitLocal('message', from, event, data, {
      transport: 'relay',
      meta: msg?.meta ?? null
    });

    this.emitLocal(event, from, data, {
      transport: 'relay',
      meta: msg?.meta ?? null
    });
  }

  _handleDataChannelMessage(peer, raw) {
    const bytes = byteLength(raw);

    peer.stats.messagesIn++;
    peer.stats.bytesIn += bytes;

    this._metrics.dcMessagesIn++;
    this._metrics.dcBytesIn += bytes;

    if (typeof raw === 'string') {
      const parsed = safeParse(raw);

      if (Array.isArray(parsed)) {
        const event = parsed[0] || 'message';
        const data = parsed[1];
        const meta = parsed[2] || null;

        this.emitLocal('message', peer.peerId, event, data, {
          transport: 'datachannel',
          meta
        });

        this.emitLocal(event, peer.peerId, data, {
          transport: 'datachannel',
          meta
        });

        return;
      }
    }

    this.emitLocal('message', peer.peerId, 'message', raw, {
      transport: 'datachannel'
    });

    this.emitLocal('data', peer.peerId, raw);
  }

  async _flushPendingCandidates(peer) {
    if (!peer.pc.remoteDescription) return;

    while (peer.pendingCandidates.length > 0) {
      const candidate = peer.pendingCandidates.shift();

      try {
        await peer.pc.addIceCandidate(candidate);
      } catch (error) {
        this._handleError(error, {
          phase: 'flushCandidate',
          peerId: peer.peerId
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Media helpers
  // ---------------------------------------------------------------------------

  async getUserMedia(constraints = { audio: true, video: true }) {
    const media = globalThis.navigator?.mediaDevices;

    if (!media || typeof media.getUserMedia !== 'function') {
      throw makeError('NO_GET_USER_MEDIA', 'navigator.mediaDevices.getUserMedia is not available.');
    }

    return media.getUserMedia(constraints);
  }

  async getDisplayMedia(constraints = { video: true, audio: false }) {
    const media = globalThis.navigator?.mediaDevices;

    if (!media || typeof media.getDisplayMedia !== 'function') {
      throw makeError('NO_GET_DISPLAY_MEDIA', 'navigator.mediaDevices.getDisplayMedia is not available.');
    }

    return media.getDisplayMedia(constraints);
  }

  async useMediaStream(stream) {
    if (!stream || typeof stream.getTracks !== 'function') {
      throw makeError('BAD_MEDIA_STREAM', 'A MediaStream with getTracks() is required.');
    }

    this.localStreams.add(stream);

    for (const peer of this.peers.values()) {
      for (const track of stream.getTracks()) {
        this._addTrackToPeer(peer, track, stream);
      }
    }

    return stream;
  }

  addTrack(track, stream = null) {
    if (!track) return [];

    this.localTracks.add(track);

    const senders = [];

    for (const peer of this.peers.values()) {
      const sender = this._addTrackToPeer(peer, track, stream);
      if (sender) senders.push({ peerId: peer.peerId, sender });
    }

    return senders;
  }

  addTrackTo(peerId, track, stream = null) {
    const peer = this.peers.get(peerId);
    if (!peer) return null;

    return this._addTrackToPeer(peer, track, stream);
  }

  removeTrack(senderOrTrack) {
    const removed = [];

    for (const peer of this.peers.values()) {
      for (const sender of Array.from(peer.senders)) {
        if (sender === senderOrTrack || sender.track === senderOrTrack) {
          try {
            peer.pc.removeTrack(sender);
            peer.senders.delete(sender);
            removed.push({ peerId: peer.peerId, sender });
          } catch (error) {
            this._handleError(error, {
              phase: 'removeTrack',
              peerId: peer.peerId
            });
          }
        }
      }
    }

    return removed;
  }

  async replaceTrack(oldTrackOrKind, newTrack) {
    const replaced = [];

    for (const peer of this.peers.values()) {
      for (const sender of peer.senders) {
        const track = sender.track;
        const match =
          track === oldTrackOrKind ||
          track?.kind === oldTrackOrKind;

        if (match && typeof sender.replaceTrack === 'function') {
          await sender.replaceTrack(newTrack);
          replaced.push({ peerId: peer.peerId, sender });
        }
      }
    }

    return replaced;
  }

  async shareScreen(constraints = { video: true, audio: false }) {
    const stream = await this.getDisplayMedia(constraints);
    this.screenStream = stream;

    await this.useMediaStream(stream);

    this._emitSignal(RTC_EVENTS.SCREEN_START, {
      data: {
        tracks: stream.getTracks().map((track) => ({
          kind: track.kind,
          id: track.id,
          label: track.label || ''
        }))
      }
    });

    stream.getTracks().forEach((track) => {
      track.addEventListener?.('ended', () => {
        this.stopScreenShare().catch((error) => {
          this._handleError(error, { phase: 'stopScreenShare:auto' });
        });
      }, { once: true });
    });

    return stream;
  }

  async stopScreenShare() {
    const stream = this.screenStream;
    if (!stream) return false;

    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {}
      this.removeTrack(track);
    }

    this.localStreams.delete(stream);
    this.screenStream = null;

    this._emitSignal(RTC_EVENTS.SCREEN_STOP, {
      data: { stopped: true }
    });

    return true;
  }

  _addTrackToPeer(peer, track, stream = null) {
    try {
      const sender = stream
        ? peer.pc.addTrack(track, stream)
        : peer.pc.addTrack(track);

      peer.senders.add(sender);
      this._metrics.tracksAdded++;

      return sender;
    } catch (error) {
      this._handleError(error, {
        phase: 'addTrack',
        peerId: peer.peerId
      });

      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Native WebRTC escape hatches
  // ---------------------------------------------------------------------------

  getPeer(peerId) {
    return this.publicPeer(this.peers.get(peerId));
  }

  getPeerConnection(peerId) {
    return this.peers.get(peerId)?.pc || null;
  }

  getDataChannel(peerId) {
    return this.peers.get(peerId)?.dc || null;
  }

  async createOffer(peerId, options = {}) {
    const peer = await this._ensurePeer(peerId);
    return peer.pc.createOffer(options);
  }

  async createAnswer(peerId, options = {}) {
    const peer = await this._ensurePeer(peerId);
    return peer.pc.createAnswer(options);
  }

  async setLocalDescription(peerId, description) {
    const peer = await this._ensurePeer(peerId);
    return peer.pc.setLocalDescription(this._wrapSessionDescription(description));
  }

  async setRemoteDescription(peerId, description) {
    const peer = await this._ensurePeer(peerId, { passive: true });
    return peer.pc.setRemoteDescription(this._wrapSessionDescription(description));
  }

  async addIceCandidate(peerId, candidate) {
    const peer = await this._ensurePeer(peerId, { passive: true });
    return peer.pc.addIceCandidate(this._wrapIceCandidate(candidate));
  }

  async getStats(peerId = null, selector = null) {
    if (peerId) {
      const pc = this.getPeerConnection(peerId);
      return pc && typeof pc.getStats === 'function'
        ? pc.getStats(selector)
        : null;
    }

    const out = {};

    for (const [id, peer] of this.peers) {
      if (typeof peer.pc.getStats === 'function') {
        out[id] = await peer.pc.getStats(selector);
      }
    }

    return out;
  }

  // ---------------------------------------------------------------------------
  // Signaling helpers
  // ---------------------------------------------------------------------------

  _outEvent(event) {
    if (this.options.eventMode === 'legacy') {
      return legacyFor(event);
    }

    return event;
  }

  _emitSignal(event, payload = {}, ack = null) {
    const body = {
      room: this.room,
      from: this.peerId,
      ...(payload || {})
    };

    return this._emitSignalRaw(this._outEvent(event), body, ack);
  }

  _emitSignalRaw(event, payload = {}, ack = null) {
    if (typeof this.signal.systemEmit === 'function') {
      return this.signal.systemEmit(event, payload, ack || undefined);
    }

    return this.signal.emit(event, payload, ack || undefined);
  }

  _signalAck(event, payload = {}, options = {}) {
    const outgoing = this._outEvent(event);
    const body = {
      room: this.room,
      from: this.peerId,
      ...(payload || {})
    };

    if (typeof this.signal.emitWithAck === 'function') {
      return this.signal.emitWithAck(outgoing, body, {
        timeoutMs: options.timeoutMs || this.options.signalTimeoutMs
      });
    }

    return new Promise((resolve, reject) => {
      let timer = null;

      if (options.timeoutMs > 0) {
        timer = setTimeout(() => {
          if (options.optional) resolve({ ok: false, code: 'TIMEOUT' });
          else reject(makeError('SIGNAL_TIMEOUT', `Signal ${event} timed out.`));
        }, options.timeoutMs);

        timer.unref?.();
      }

      this._emitSignalRaw(outgoing, body, (reply) => {
        if (timer) clearTimeout(timer);
        resolve(reply);
      });
    });
  }

  _wrapSessionDescription(description) {
    const desc = normalizeDescription(description);

    if (!desc) return description;

    if (this.RTCSessionDescription) {
      try {
        return new this.RTCSessionDescription(desc);
      } catch {
        return desc;
      }
    }

    return desc;
  }

  _wrapIceCandidate(candidate) {
    if (!candidate) return candidate;

    if (this.RTCIceCandidate) {
      try {
        return new this.RTCIceCandidate(candidate);
      } catch {
        return candidate;
      }
    }

    return candidate;
  }

  // ---------------------------------------------------------------------------
  // Observability
  // ---------------------------------------------------------------------------

  capabilities() {
    return {
      version: DETERMINISTIC_RTC_CLIENT_VERSION,
      dataChannel: true,
      media: typeof globalThis.navigator?.mediaDevices?.getUserMedia === 'function',
      screenShare: typeof globalThis.navigator?.mediaDevices?.getDisplayMedia === 'function',
      peerConnection: !!this.RTCPeerConnection,
      topology: this.options.topology,
      eventMode: this.options.eventMode
    };
  }

  snapshot() {
    const peers = {};

    for (const [peerId, peer] of this.peers) {
      peers[peerId] = this.publicPeer(peer);
    }

    return {
      version: DETERMINISTIC_RTC_CLIENT_VERSION,
      state: this.state,
      joined: this.joined,
      closed: this.closed,

      room: this.room,
      peerId: this.peerId,
      sessionId: this.sessionId,
      topology: this.topology,

      signal: typeof this.signal.snapshot === 'function'
        ? this.signal.snapshot()
        : {
            connected: this.signal.connected,
            disconnected: this.signal.disconnected
          },

      iceServers: this.iceServers,
      peers,

      local: {
        streams: this.localStreams.size,
        tracks: this.localTracks.size,
        screenSharing: !!this.screenStream
      },

      metrics: { ...this._metrics }
    };
  }

  metrics() {
    return this.snapshot();
  }

  health() {
    let open = 0;
    let failed = 0;
    let queued = 0;

    for (const peer of this.peers.values()) {
      if (peer.dc?.readyState === 'open') open++;
      if (
        peer.pc.connectionState === 'failed' ||
        peer.pc.iceConnectionState === 'failed'
      ) {
        failed++;
      }
      queued += peer.queue.length;
    }

    return {
      ok: this.joined && !this.closed && failed === 0,
      joined: this.joined,
      closed: this.closed,
      peers: this.peers.size,
      openDataChannels: open,
      failedPeers: failed,
      queuedMessages: queued,
      signalConnected: this.signal.connected === true,
      at: now()
    };
  }

  compat() {
    return {
      client: 'DeterministicRTCClient',
      version: DETERMINISTIC_RTC_CLIENT_VERSION,

      nativeWebRTCCompatibility: {
        RTCPeerConnection: 'exposed through getPeerConnection(peerId)',
        RTCDataChannel: 'exposed through getDataChannel(peerId)',
        getUserMedia: 'available through getUserMedia() when browser supports it',
        getDisplayMedia: 'available through shareScreen() when browser supports it',
        getStats: 'available through getStats(peerId?)'
      },

      rawNodeCompatibility: {
        signaling: 'RawSocketClient',
        canonicalEvents: 'rtc:*',
        legacyEvents: '__rtc:* inbound supported',
        deterministicMesh: true,
        dataChannelEnvelope: '[event, data, meta]',
        websocketRelayFallback: this.options.relayFallback
      },

      browserLimitations: [
        'Browsers control parts of ICE candidate gathering and connectivity checks.',
        'TURN may be required for hard NAT or firewall cases.',
        'Browsers restrict low-level network access.',
        'WebRTC behavior can differ across browsers.',
        'Browser WebSocket handshakes cannot set arbitrary headers.',
        'Peer-to-peer delivery is not guaranteed without relay/TURN fallback.'
      ]
    };
  }

  migrationGuide() {
    return [
      ['new RTCPeerConnection(config)', 'client.getPeerConnection(peerId) after join/peer creation'],
      ['pc.createDataChannel(label)', 'automatic deterministic DataChannel creation, or client.getDataChannel(peerId)'],
      ['pc.ondatachannel', "client.on('peer:open', peerId => ...) and client.on('message', ...)"],
      ['pc.ontrack', "client.on('track', ({ peerId, track, streams }) => ...)"],
      ['pc.addTrack(track, stream)', 'client.addTrack(track, stream) or client.addTrackTo(peerId, track, stream)'],
      ['manual offer/answer', 'deterministic lower-peer-offers negotiation'],
      ['manual ICE signaling', 'automatic rtc:ice signaling through RawSocketClient'],
      ['custom signaling server', 'RawNode WebRTCSignalingHub with rtc:* events'],
      ['legacy __rtc:* signaling', 'supported inbound; set eventMode:"legacy" for outbound']
    ];
  }

  _startStatsTimer() {
    const interval = toNonNegativeInt(this.options.statsIntervalMs, 0);
    if (!interval) return;

    this._statsTimer = setInterval(() => {
      this.emitLocal('stats', this.snapshot());

      this._emitSignal(RTC_EVENTS.STATS, {
        data: this.compactStats()
      });
    }, interval);

    this._statsTimer.unref?.();
  }

  _stopStatsTimer() {
    if (this._statsTimer) {
      clearInterval(this._statsTimer);
      this._statsTimer = null;
    }
  }

  compactStats() {
    return {
      peerId: this.peerId,
      room: this.room,
      peers: this.peers.size,
      metrics: { ...this._metrics },
      at: now()
    };
  }

  _metric(name, value = 1, tags = {}) {
    if (!isFn(this.options.onMetric)) return;

    try {
      this.options.onMetric(name, value, tags, this);
    } catch {
      // ignore
    }
  }

  _debug(message, details = null) {
    if (!this.options.debug) return;

    this.emitLocal('debug', message, details);

    if (isFn(this.options.onDebug)) {
      try {
        this.options.onDebug(message, details, this);
      } catch {}
    }
  }

  _handleError(error, meta = null) {
    this._metrics.errors++;

    const payload = {
      error,
      message: error?.message || String(error),
      code: error?.code || null,
      meta,
      at: now()
    };

    this.emitLocal('error', payload);

    if (isFn(this.options.onError)) {
      try {
        this.options.onError(error, meta, this);
      } catch {}
    }
  }
}

export function createDeterministicRTCClient(wsUrl, options = {}) {
  return new DeterministicRTCClient(wsUrl, options);
}

export default DeterministicRTCClient;
