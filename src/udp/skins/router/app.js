'use strict';

import { EventEmitter } from 'node:events';
import { RawNodeServer } from '../../core/server.js';
import { SessionStore } from '../reliable/session-store.js';
import { writeHeader } from '../../protocol/header.js';
import {
  PACKET_TYPES,
  HEADER_SIZE,
  ACK_MASK_SIZE,
  DEFAULTS,
  HANDSHAKE_VERSION,
  HANDSHAKE_NONCE_SIZE,
  COOKIE_SIZE,
} from '../../protocol/opcodes.js';
import { CookieProtector } from '../../protocol/handshake-cookie.js';
import { createCodec, deriveSessionSalt } from '../../protocol/codec/index.js';
import { BoundedAdmissionController } from '../../enterprise/bounded-admission.js';
import { MetricRegistry } from '../../enterprise/metrics.js';

function isThenable(value) { return value && typeof value.then === 'function'; }
function sleep(ms) { return new Promise((resolve) => { const timer = setTimeout(resolve, ms); timer.unref?.(); }); }
function safeError(error) { return error ? { name: error.name, code: error.code || null, message: error.message || String(error) } : null; }

export class App extends EventEmitter {
  constructor(options = {}) {
    super();
    const handshake = options.handshake || {};
    const rateLimit = handshake.rateLimit || {};
    const amp = handshake.amp || {};
    this.options = {
      type: options.type || 'udp4',
      reuseAddr: options.reuseAddr !== false,
      maxPacketSize: options.maxPacketSize ?? 8192,
      recvBufferSize: options.recvBufferSize,
      sendBufferSize: options.sendBufferSize,
      logger: options.logger,
      session: {
        tickIntervalMs: options.session?.tickIntervalMs ?? 25,
        cleanupIntervalMs: options.session?.cleanupIntervalMs ?? 5000,
        idleTimeoutMs: options.session?.idleTimeoutMs ?? DEFAULTS.sessionIdleTimeout,
        maxSessions: options.session?.maxSessions ?? 100000,
        maxCleanupPerRun: options.session?.maxCleanupPerRun ?? 2000,
      },
      peer: {
        maxChunkSize: options.peer?.maxChunkSize ?? DEFAULTS.maxChunkSize,
        maxMessageSize: options.peer?.maxMessageSize ?? DEFAULTS.maxMessageSize,
        maxPending: options.peer?.maxPending ?? DEFAULTS.maxPending,
        maxQueue: options.peer?.maxQueue ?? DEFAULTS.maxQueue,
        maxRetries: options.peer?.maxRetries ?? DEFAULTS.maxRetries,
        initialRto: options.peer?.initialRto ?? DEFAULTS.initialRto,
        minRto: options.peer?.minRto ?? DEFAULTS.minRto,
        maxRto: options.peer?.maxRto ?? DEFAULTS.maxRto,
        ackDelay: options.peer?.ackDelay ?? DEFAULTS.ackDelay,
        reorderWindow: options.peer?.reorderWindow ?? DEFAULTS.reorderWindow,
        reassemblyTimeout: options.peer?.reassemblyTimeout ?? DEFAULTS.reassemblyTimeout,
        maxReassemblyBuckets: options.peer?.maxReassemblyBuckets ?? DEFAULTS.maxReassemblyBuckets,
        maxReassemblyParts: options.peer?.maxReassemblyParts ?? DEFAULTS.maxReassemblyParts,
        maxReassemblyBytes: options.peer?.maxReassemblyBytes ?? DEFAULTS.maxReassemblyBytes,
      },
      limits: {
        maxJsonBytes: options.limits?.maxJsonBytes ?? 64 * 1024,
        maxPayloadBytes: options.limits?.maxPayloadBytes ?? DEFAULTS.maxMessageSize,
      },
      handshake: {
        mode: ['off', 'compat', 'required'].includes(handshake.mode) ? handshake.mode : 'off',
        secret: handshake.secret || options.secret || 'change-me',
        rateLimit: {
          windowMs: Math.max(1, Number(rateLimit.windowMs) || 1000),
          maxAttempts: Math.max(0, Number(rateLimit.maxAttempts ?? rateLimit.max) || 20),
          maxEntries: Math.max(1, Number(rateLimit.maxEntries) || 65_536),
        },
        amp: {
          maxFactor: Math.max(1, Number(amp.maxFactor ?? handshake.amplificationLimit) || 3),
          maxBytes: Math.max(HEADER_SIZE, Number(amp.maxBytes ?? handshake.maxUnvalidatedResponseBytes) || 65_536),
        },
      },
      admission: {
        maxEntries: Math.max(1, Number(options.admission?.maxEntries) || 65_536),
        ttlMs: Math.max(1, Number(options.admission?.ttlMs) || 60_000),
        ratePerSecond: Math.max(1, Number(options.admission?.ratePerSecond) || 200),
        burst: Math.max(1, Number(options.admission?.burst) || 400),
        cleanupBudget: Math.max(1, Number(options.admission?.cleanupBudget) || 16),
      },
      codec: {
        mode: options.codec?.mode ?? 'json',
        allowLegacyJson: options.codec?.allowLegacyJson !== false,
        encryption: {
          enabled: options.codec?.encryption?.enabled ?? false,
          required: options.codec?.encryption?.required ?? false,
          algorithm: options.codec?.encryption?.algorithm ?? 'aes-256-gcm',
          secrets: options.codec?.encryption?.secrets ?? (options.codec?.encryption?.secret ? [options.codec.encryption.secret] : undefined),
          activeKeyId: options.codec?.encryption?.activeKeyId ?? 0,
          bindHandshake: options.codec?.encryption?.bindHandshake ?? 'prefer',
          requireValidated: options.codec?.encryption?.requireValidated ?? ((handshake.mode ?? 'off') !== 'off'),
          replayWindow: options.codec?.encryption?.replayWindow ?? 64,
        },
      },
    };

    this.server = null;
    this.sessions = null;
    this.codec = createCodec({ ...this.options.codec, limits: this.options.limits }, 'server');
    this.admission = new BoundedAdmissionController(this.options.admission);
    this._cookie = new CookieProtector({
      secret: this.options.handshake.secret,
      rotateMs: 60_000,
      allowedSkewBuckets: 1,
    });
    this._hsRate = new Map();
    this.routes = new Map();
    this.middlewares = [];
    this.state = 'idle';
    this.startedAt = 0;
    this.lastError = null;
    this._draining = false;
    this._listenPromise = null;
    this._closePromise = null;
    this._unbindPromise = null;
    this._recyclingTransport = false;
    this._terminalClosed = false;
    this.stats = {
      packets: 0,
      messages: 0,
      parseErrors: 0,
      codecDecodeErrors: 0,
      codecEncodeErrors: 0,
      decryptErrors: 0,
      replayDrops: 0,
      routeErrors: 0,
      notFound: 0,
      handshakeIn: 0,
      handshakeChallenge: 0,
      handshakeOk: 0,
      handshakeRejected: 0,
      handshakeRateLimited: 0,
      droppedUnvalidated: 0,
      admissionRejected: 0,
      ampIn: 0,
      ampOut: 0,
      ampDrops: 0,
      drainingDrops: 0,
      dropped: 0,
    };
    this.metricRegistry = new MetricRegistry({ maxSeriesPerMetric: 16 });
    this._metric = {
      packets: this.metricRegistry.counter('rawnode_udp_packets_total', 'RawNode UDP packets processed.'),
      messages: this.metricRegistry.counter('rawnode_udp_messages_total', 'RawNode UDP application messages processed.'),
      drops: this.metricRegistry.counter('rawnode_udp_drops_total', 'RawNode UDP dropped operations.', ['reason']),
      handshakes: this.metricRegistry.counter('rawnode_udp_handshakes_total', 'RawNode UDP handshake outcomes.', ['outcome']),
      peers: this.metricRegistry.gauge('rawnode_udp_peers', 'RawNode UDP peer sessions.'),
      pending: this.metricRegistry.gauge('rawnode_udp_pending_reliable', 'RawNode UDP reliable packets awaiting acknowledgement.'),
      queued: this.metricRegistry.gauge('rawnode_udp_queued_messages', 'RawNode UDP messages queued behind reliability windows.'),
      draining: this.metricRegistry.gauge('rawnode_udp_draining', 'RawNode UDP draining state.'),
    };

    this._installTransport();
  }

  _installTransport() {
    this.server = new RawNodeServer({
      type: this.options.type,
      reuseAddr: this.options.reuseAddr,
      maxPacketSize: this.options.maxPacketSize,
      recvBufferSize: this.options.recvBufferSize,
      sendBufferSize: this.options.sendBufferSize,
      logger: this.options.logger,
    });
    this.sessions = new SessionStore(this.server, {
      ...this.options.session,
      peerOptions: this.options.peer,
    });
    this.server.on('packet', (packet, rinfo) => {
      if (!this._active) {
        this.stats.dropped = (this.stats.dropped || 0) + 1;
        this._metric.drops.inc({ reason: 'not_active' });
        super.emit('preActivationDrop', { packet, rinfo });
        return;
      }
      this._handlePacket(packet, rinfo);
    });
    this.server.on('serverError', (error) => this._emitError(error, 'server'));
    this.server.on('sendError', (error) => this._emitError(error, 'send'));
    this.server.on('raw', (msg, rinfo) => {
      if (!this._active) return;
      super.emit('raw', msg, rinfo);
    });
    this.server.on('close', () => {
      if (this._recyclingTransport) {
        super.emit('transportClose');
        return;
      }
      this.state = 'closed';
      super.emit('close');
    });
    return this;
  }

  on(path, handler) {
    if (typeof handler !== 'function') throw new TypeError('UDP route handler must be a function');
    this.routes.set(String(path), handler);
    return this;
  }
  route(path, handler) { return this.on(path, handler); }
  off(path) { return this.routes.delete(String(path)); }
  use(middleware) {
    if (typeof middleware !== 'function') throw new TypeError('UDP middleware must be a function');
    this.middlewares.push(middleware);
    return this;
  }
  onLifecycle(event, listener) { super.on(event, listener); return this; }
  offLifecycle(event, listener) { super.off(event, listener); return this; }

  listen(port, address) {
    if (this._terminalClosed) {
      return Promise.reject(Object.assign(new Error('UDP application is closed'), { code: 'UDP_APP_CLOSED' }));
    }
    if (this.state === 'listening') return Promise.resolve(this.address());
    if (this._listenPromise) return this._listenPromise;
    this._draining = false;
    this.state = 'starting';
    this._listenPromise = this.server.bind(port, address).then((bound) => {
      this.state = 'listening';
      this.startedAt ||= Date.now();
      super.emit('listening', bound);
      return bound;
    }).catch((error) => {
      this._listenPromise = null;
      this.state = 'failed';
      this.lastError = safeError(error);
      throw error;
    });
    return this._listenPromise;
  }
  bind(port, address) { return this.listen(port, address); }
  address() { return this.server.address(); }
  activate() { if (!this._closed) { this._active = true; super.emit('activated', this.address()); } return this; }
  deactivate() { this._active = false; return this; }
  get active() { return this._active && !this._closed && !this._draining; }

  beginDrain(options = {}) {
    if (this._draining || this.state === 'closed') return this;
    this._draining = true;
    this._active = false;
    this.state = 'draining';
    this._metric.draining.set({}, 1);
    super.emit('draining', { deadline: options.deadline || null, peers: this.sessions.sessions.size });
    return this;
  }

  _emitError(error, phase) {
    this.lastError = safeError(error);
    const payload = { error, phase, at: Date.now() };
    if (this.listenerCount('error') > 0) super.emit('error', error, payload);
    else super.emit('udpError', payload);
  }

  _handshakeAllow(ip, now = Date.now()) {
    const limits = this.options.handshake.rateLimit;
    if (limits.maxAttempts <= 0) return true;
    let entry = this._hsRate.get(ip);
    if (!entry) {
      if (this._hsRate.size >= limits.maxEntries) {
        const oldest = this._hsRate.keys().next().value;
        if (oldest !== undefined) this._hsRate.delete(oldest);
      }
      this._hsRate.set(ip, { windowStart: now, count: 1 });
      return true;
    }
    if (now - entry.windowStart >= limits.windowMs) {
      entry.windowStart = now;
      entry.count = 1;
      this._hsRate.delete(ip);
      this._hsRate.set(ip, entry);
      return true;
    }
    entry.count++;
    return entry.count <= limits.maxAttempts;
  }

  _allowStatelessResponse(inboundBytes, outputBytes) {
    if (this.options.handshake.mode === 'off') return true;
    const amp = this.options.handshake.amp;
    return outputBytes <= amp.maxBytes && outputBytes <= Math.max(HEADER_SIZE, inboundBytes * amp.maxFactor);
  }

  _sendHandshakeFrame(rinfo, payload, inboundBytes = HEADER_SIZE) {
    const payloadBytes = payload?.length || 0;
    const total = HEADER_SIZE + payloadBytes;
    if (!this._allowStatelessResponse(inboundBytes, total)) {
      this.stats.ampDrops++;
      this._metric.drops.inc({ reason: 'amplification' });
      return false;
    }
    const buffer = Buffer.allocUnsafe(total);
    writeHeader(buffer, PACKET_TYPES.HANDSHAKE, 0, 0);
    if (payloadBytes) payload.copy(buffer, HEADER_SIZE);
    const sent = this.server.sendRaw(buffer, rinfo.port, rinfo.address);
    if (sent) {
      this.stats.ampOut += total;
    }
    return sent;
  }

  _admitNewPeer(rinfo) {
    if (this._draining) {
      this.stats.drainingDrops++;
      this._metric.drops.inc({ reason: 'draining' });
      return null;
    }
    const decision = this.admission.check(rinfo.address || 'unknown');
    if (!decision.accepted) {
      this.stats.admissionRejected++;
      this._metric.drops.inc({ reason: `admission_${decision.reason}` });
      super.emit('admissionRejected', { rinfo, decision });
      return null;
    }
    return this.sessions.get(rinfo);
  }

  _handleHandshake(packet, rinfo) {
    this.stats.handshakeIn++;
    this._metric.handshakes.inc({ outcome: 'received' });
    if (this._draining) {
      this.stats.handshakeRejected++;
      this.stats.drainingDrops++;
      this._metric.handshakes.inc({ outcome: 'draining' });
      return;
    }
    const mode = this.options.handshake.mode;
    const payload = packet.payload;
    const inboundBytes = packet.bytes || (HEADER_SIZE + (payload?.length || 0));
    this.stats.ampIn += inboundBytes;

    if (mode === 'off') {
      if (payload?.length >= 1 + HANDSHAKE_NONCE_SIZE && payload.readUInt8(0) === HANDSHAKE_VERSION) {
        const nonce = payload.subarray(1, 1 + HANDSHAKE_NONCE_SIZE);
        const serverCaps = Number(this.codec?.caps || 0) & 0xff;
        const output = Buffer.allocUnsafe(1 + HANDSHAKE_NONCE_SIZE + 1);
        output.writeUInt8(HANDSHAKE_VERSION, 0);
        nonce.copy(output, 1);
        output.writeUInt8(serverCaps, 1 + HANDSHAKE_NONCE_SIZE);
        this._sendHandshakeFrame(rinfo, output, inboundBytes);
      } else this._sendHandshakeFrame(rinfo, null, inboundBytes);
      this._metric.handshakes.inc({ outcome: 'legacy' });
      return;
    }

    if (!payload?.length) {
      if (mode === 'compat' && this._handshakeAllow(rinfo.address)) this._sendHandshakeFrame(rinfo, null, inboundBytes);
      return;
    }
    if (payload.readUInt8(0) !== HANDSHAKE_VERSION || payload.length < 1 + HANDSHAKE_NONCE_SIZE) {
      this.stats.handshakeRejected++;
      this._metric.handshakes.inc({ outcome: 'invalid' });
      if (mode === 'compat' && this._handshakeAllow(rinfo.address)) this._sendHandshakeFrame(rinfo, null, inboundBytes);
      return;
    }

    const nonce = payload.subarray(1, 1 + HANDSHAKE_NONCE_SIZE);
    const cookieOffset = 1 + HANDSHAKE_NONCE_SIZE;
    const hasCookie = payload.length >= cookieOffset + COOKIE_SIZE;
    const cookie = hasCookie ? payload.subarray(cookieOffset, cookieOffset + COOKIE_SIZE) : null;
    if (cookie && this._cookie.verify(rinfo, nonce, cookie)) {
      let peer = this.sessions.peek(rinfo);
      if (!peer) peer = this._admitNewPeer(rinfo);
      if (!peer) {
        this.stats.handshakeRejected++;
        this._metric.handshakes.inc({ outcome: 'admission_rejected' });
        return;
      }
      peer.setValidated(true);
      const salt = deriveSessionSalt(nonce, cookie);
      if (salt) { peer._sessionSalt = salt; if (peer.__rnCodec) delete peer.__rnCodec; }
      const capsOffset = cookieOffset + COOKIE_SIZE;
      const clientCaps = payload.length > capsOffset ? payload.readUInt8(capsOffset) : 0;
      const serverCaps = Number(this.codec?.caps || 0) & 0xff;
      peer._rnCodecLocalCaps = serverCaps;
      peer._rnCodecRemoteCaps = clientCaps;
      peer._rnCodecCaps = serverCaps & clientCaps;
      this.stats.handshakeOk++;
      this._metric.handshakes.inc({ outcome: 'accepted' });
      super.emit('peerValidated', peer, rinfo);
      const output = Buffer.allocUnsafe(1 + HANDSHAKE_NONCE_SIZE + 1);
      output.writeUInt8(HANDSHAKE_VERSION, 0);
      nonce.copy(output, 1);
      output.writeUInt8(serverCaps, 1 + HANDSHAKE_NONCE_SIZE);
      this._sendHandshakeFrame(rinfo, output, inboundBytes);
      return;
    }

    if (!this._handshakeAllow(rinfo.address)) {
      this.stats.handshakeRateLimited++;
      this._metric.handshakes.inc({ outcome: 'rate_limited' });
      return;
    }
    const issued = this._cookie.issue(rinfo, nonce);
    const output = Buffer.allocUnsafe(1 + HANDSHAKE_NONCE_SIZE + COOKIE_SIZE);
    output.writeUInt8(HANDSHAKE_VERSION, 0);
    nonce.copy(output, 1);
    issued.copy(output, 1 + HANDSHAKE_NONCE_SIZE);
    if (this._sendHandshakeFrame(rinfo, output, inboundBytes)) {
      this.stats.handshakeChallenge++;
      this._metric.handshakes.inc({ outcome: 'challenge' });
    }
  }

  _canSendToPeer(peer, payloadBytes) {
    const mode = this.options.handshake.mode;
    if (mode === 'off' || peer.validated) return true;
    const amp = this.options.handshake.amp;
    if (HEADER_SIZE + payloadBytes > amp.maxBytes) {
      this.stats.ampDrops++;
      this._metric.drops.inc({ reason: 'amplification_response_cap' });
      return false;
    }
    const estimated = HEADER_SIZE + payloadBytes;
    const nextOut = (peer._ampOut || 0) + estimated;
    const budget = Math.max(HEADER_SIZE, (peer._ampIn || 0) * amp.maxFactor);
    if (nextOut > budget) {
      this.stats.ampDrops++;
      this._metric.drops.inc({ reason: 'amplification_budget' });
      return false;
    }
    peer._ampOut = nextOut;
    this.stats.ampOut += estimated;
    return true;
  }

  _sendObject(peer, object, reliable) {
    try {
      const buffer = this.codec.encode(object, { peer });
      if (!buffer || !this._canSendToPeer(peer, buffer.length)) return false;
      return peer.send(buffer, reliable);
    } catch (error) {
      this.stats.codecEncodeErrors++;
      this._emitError(error, 'encode');
      return false;
    }
  }

  _handlePacket(packet, rinfo) {
    this.stats.packets++;
    this._metric.packets.inc();
    if (packet.type === PACKET_TYPES.HANDSHAKE) return this._handleHandshake(packet, rinfo);

    const mode = this.options.handshake.mode;
    let peer = this.sessions.peek(rinfo);
    if (!peer) {
      if (mode === 'required') {
        this.stats.droppedUnvalidated++;
        this._metric.drops.inc({ reason: 'unvalidated' });
        return;
      }
      peer = this._admitNewPeer(rinfo);
    }
    if (!peer) return;
    if (mode === 'required' && !peer.validated) {
      this.stats.droppedUnvalidated++;
      this._metric.drops.inc({ reason: 'unvalidated' });
      return;
    }
    if (mode !== 'off' && !peer.validated) {
      const bytes = Number.isInteger(packet.bytes) ? packet.bytes : HEADER_SIZE + (packet.payload?.length || 0);
      peer._ampIn = (peer._ampIn || 0) + bytes;
      this.stats.ampIn += bytes;
    }

    peer.handleRemoteAck(packet.ack);
    if (packet.type === PACKET_TYPES.ACK) {
      if (packet.payload?.length >= ACK_MASK_SIZE) peer.handleAck(peer.remoteAck, packet.payload.readUInt32BE(0));
      return;
    }
    if (packet.type === PACKET_TYPES.FRAGMENT) {
      for (const payload of peer.handleFragment(packet.seq, packet.payload)) this._processMessage(payload, rinfo, peer);
      return;
    }
    if (packet.type === PACKET_TYPES.RELIABLE) {
      for (const payload of peer.handleReliable(packet.seq, packet.payload)) this._processMessage(payload, rinfo, peer);
      return;
    }
    if (packet.type === PACKET_TYPES.UNRELIABLE) this._processMessage(packet.payload, rinfo, peer);
  }

  _processMessage(payloadBuffer, rinfo, peer) {
    if (!payloadBuffer?.length || payloadBuffer.length > this.options.limits.maxPayloadBytes) {
      if (payloadBuffer?.length) this._metric.drops.inc({ reason: 'payload_limit' });
      return;
    }
    let message;
    try { message = this.codec.decode(payloadBuffer, { peer, rinfo }); }
    catch (error) {
      this.stats.codecDecodeErrors++;
      if (error?.code === 'RN_CODEC_REPLAY') this.stats.replayDrops++;
      else if (error?.code === 'RN_CODEC_DECRYPT') this.stats.decryptErrors++;
      else this.stats.parseErrors++;
      this._metric.drops.inc({ reason: error?.code === 'RN_CODEC_REPLAY' ? 'replay' : 'decode' });
      return;
    }
    if (!message || typeof message.p !== 'string') {
      this.stats.parseErrors++;
      this._metric.drops.inc({ reason: 'invalid_message' });
      return;
    }
    this.stats.messages++;
    this._metric.messages.inc();
    const req = { id: message.i ?? null, path: message.p, body: message.d, rinfo, peer };
    const res = {
      send: (path, data, reliable = true) => {
        const output = { p: path, d: data };
        if (req.id != null) output.i = req.id;
        return this._sendObject(peer, output, reliable);
      },
      reply: (data, reliable = true) => {
        const output = { p: req.path, d: data };
        if (req.id != null) output.i = req.id;
        return this._sendObject(peer, output, reliable);
      },
    };
    this._runMiddleware(0, req, res);
  }

  _runMiddleware(index, req, res) {
    if (index < this.middlewares.length) {
      const middleware = this.middlewares[index];
      try {
        const result = middleware(req, res, () => this._runMiddleware(index + 1, req, res));
        if (isThenable(result)) result.catch((error) => this._handleRouteError(error));
      } catch (error) { this._handleRouteError(error); }
      return;
    }
    const handler = this.routes.get(req.path);
    if (!handler) { this.stats.notFound++; return; }
    try {
      const result = handler(req.body, res, req);
      if (isThenable(result)) result.catch((error) => this._handleRouteError(error));
    } catch (error) { this._handleRouteError(error); }
  }

  _handleRouteError(error) {
    this.stats.routeErrors++;
    this._emitError(error, 'route');
    super.emit('handlerError', error);
  }

  reliabilitySnapshot() {
    let pending = 0;
    let queued = 0;
    let acknowledgements = 0;
    let retransmissions = 0;
    for (const peer of this.sessions.sessions.values()) {
      pending += peer.pending?.size || 0;
      queued += peer.sendQueue?.length || 0;
      if (peer.needsAck) acknowledgements++;
      for (const record of peer.pending?.values?.() || []) retransmissions += record.retries || 0;
    }
    return { pending, queued, acknowledgements, retransmissions };
  }

  async waitForIdle(timeoutMs = 0) {
    const deadline = timeoutMs > 0 ? Date.now() + Number(timeoutMs) : Infinity;
    while (true) {
      const current = this.reliabilitySnapshot();
      if (current.pending === 0 && current.queued === 0 && current.acknowledgements === 0) return this;
      if (Date.now() >= deadline) throw Object.assign(new Error('Timed out waiting for UDP reliability work to drain'), { code: 'UDP_DRAIN_TIMEOUT', details: current });
      await sleep(10);
    }
  }

  health() {
    const reliability = this.reliabilitySnapshot();
    const server = this.server.health();
    return {
      ok: this.state !== 'closed' && this.state !== 'failed',
      live: this.state !== 'closed',
      ready: this.state === 'listening' && !this._draining && server.ready,
      draining: this._draining,
      state: this.state,
      active: this.active,
      address: this.address(),
      peers: this.sessions.sessions.size,
      reliability,
      admission: this.admission.snapshot(),
      server,
      lastError: this.lastError,
    };
  }

  metrics(format = 'snapshot') {
    const reliability = this.reliabilitySnapshot();
    this._metric.peers.set({}, this.sessions.sessions.size);
    this._metric.pending.set({}, reliability.pending);
    this._metric.queued.set({}, reliability.queued);
    this._metric.draining.set({}, this._draining ? 1 : 0);
    if (format === 'prometheus') return this.metricRegistry.toPrometheus();
    return {
      stats: { ...this.stats },
      server: this.server.getStats(),
      admission: this.admission.snapshot(),
      peers: this.sessions.sessions.size,
      reliability,
    };
  }
  diagnostics() {
    return {
      ...this.health(),
      metrics: this.metrics(),
      routes: Array.from(this.routes.keys()),
      middleware: this.middlewares.length,
      handshake: {
        mode: this.options.handshake.mode,
        rateEntries: this._hsRate.size,
        amp: { ...this.options.handshake.amp },
      },
    };
  }
  snapshot() { return this.diagnostics(); }
  ref() { this.server.ref(); return this; }
  unref() { this.server.unref(); return this; }

  unbind(options = {}) {
    if (this._unbindPromise) return this._unbindPromise;
    if (this._terminalClosed) return Promise.resolve(this.health());
    this._unbindPromise = (async () => {
      this.deactivate();
      this._draining = true;
      const timeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
      try { await this.waitForIdle(timeoutMs); }
      catch (error) { if (options.force === false) throw error; this.lastError = safeError(error); }
      this.sessions?.destroy?.();
      this.admission.clear();
      this._hsRate.clear();
      this._recyclingTransport = true;
      try { await this.server?.close?.(); }
      finally { this._recyclingTransport = false; }
      this._installTransport();
      this.state = 'idle';
      this.startedAt = 0;
      this._draining = false;
      this._listenPromise = null;
      this._closePromise = null;
      super.emit('unbound');
      return this.health();
    })().finally(() => { this._unbindPromise = null; });
    return this._unbindPromise;
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this._terminalClosed = true;
      this.beginDrain(options);
      const timeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
      try { await this.waitForIdle(timeoutMs); }
      catch (error) { if (options.force === false) throw error; this.lastError = safeError(error); }
      this.sessions.destroy();
      this.admission.clear();
      this._hsRate.clear();
      await this.server.close();
      this.state = 'closed';
      return this.health();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
