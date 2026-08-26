'use strict';

import { EventEmitter } from 'node:events';
import { frameMessage, FRAME_TYPE } from '../../utils/Framer.js';
import { FrameParser } from '../../utils/FrameParser.js';
import { WriteQueue } from '../../utils/WriteQueue.js';
import { parseJsonBuffer } from '../../utils/JsonParse.js';
import { stringifyJson } from '../../utils/JsonStringify.js';
import { COMPRESSION_ALGO, compress, decompress, shouldCompress } from '../../utils/Compression.js';
import { isPlainObject, validateEventName, compileSchema } from '../../utils/ProtocolGuards.js';
import { MetricsRegistry } from '../../observability/MetricsRegistry.js';
import { TcpFlightRecorder } from '../../observability/TcpFlightRecorder.js';
import { IngressController } from '../../flow/IngressController.js';
import { MemoryBudget } from '../../flow/MemoryBudget.js';
import { CompressionBudget } from '../../protocol/compression/CompressionBudget.js';
import { ProtocolNegotiator } from '../../protocol/ProtocolNegotiator.js';
import { CAPABILITY } from '../../protocol/constants.js';
import { MiddlewarePipeline } from '../../runtime/MiddlewarePipeline.js';
import { tcpAsyncContext } from '../../runtime/AsyncContext.js';
import { clusterIpc, publishToCluster } from '../../core/Cluster.js';
import { TcpCapacityError, TcpProtocolError, TcpTimeoutError } from '../../errors/TcpError.js';
import RoomManager from './RoomManager.js';
import TcpSocket from './TcpSocket.js';
import BroadcastOperator from './BroadcastOperator.js';
import Namespace from './Namespace.js';
import PresenceManager from './PresenceManager.js';

function noopLogger() { return { debug() {}, info() {}, warn() {}, error() {} }; }
function isPromise(value) { return value && typeof value.then === 'function'; }
function timerPromise(ms, options = {}) { return new Promise((_, reject) => { const timer = setTimeout(() => reject(new TcpTimeoutError(options.message || 'TCP operation timed out', { code: options.code || 'TCP_TIMEOUT' })), ms); if (options.unrefTimers) timer.unref?.(); options.onTimer?.(timer); }); }

export default class SocketSkin extends EventEmitter {
  constructor(options = {}) {
    super();
    const flow = options.flow || {};
    const protocol = options.protocol || {};
    const compression = options.compression || {};
    const observability = options.observability || {};
    this.options = {
      profile: options.profile || 'compat',
      maxFrameSize: options.maxFrameSize ?? flow.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? flow.maxQueueBytesPerSocket ?? 16 * 1024 * 1024,
      maxQueueItemsPerSocket: options.maxQueueItemsPerSocket ?? flow.maxQueueItemsPerSocket ?? 10_000,
      maxSocketWritableBytes: options.maxSocketWritableBytes ?? flow.maxSocketWritableBytes ?? 64 * 1024 * 1024,
      maxIngressBytesPerSocket: options.maxIngressBytesPerSocket ?? flow.maxIngressBytesPerSocket ?? 32 * 1024 * 1024,
      maxIngressFramesPerSocket: options.maxIngressFramesPerSocket ?? flow.maxIngressFramesPerSocket ?? 10_000,
      ingressHighWaterBytes: options.ingressHighWaterBytes ?? flow.ingressHighWaterBytes ?? 16 * 1024 * 1024,
      ingressLowWaterBytes: options.ingressLowWaterBytes ?? flow.ingressLowWaterBytes ?? 8 * 1024 * 1024,
      maxGlobalBufferedBytes: options.maxGlobalBufferedBytes ?? flow.maxGlobalBufferedBytes ?? 0,
      overflow: options.overflow || flow.overflow || 'disconnect',
      ackTimeoutMs: options.ackTimeoutMs ?? protocol.ackTimeoutMs ?? 10_000,
      handshakeTimeoutMs: options.handshakeTimeoutMs ?? protocol.handshakeTimeoutMs ?? 10_000,
      messageTimeoutMs: options.messageTimeoutMs ?? protocol.messageTimeoutMs ?? 30_000,
      clusterBroadcast: options.clusterBroadcast !== false,
      clusterNamespace: options.clusterNamespace || 'default',
      logger: options.logger || noopLogger(),
      unrefTimers: options.unrefTimers === true,
      closeWorkerPoolsOnClose: options.closeWorkerPoolsOnClose === true,
      jsonWorker: {
        enabled: !!options.jsonWorker?.enabled,
        asyncThresholdBytes: options.jsonWorker?.asyncThresholdBytes ?? 64 * 1024,
        poolSize: options.jsonWorker?.poolSize ?? 2,
        maxPending: options.jsonWorker?.maxPending ?? 2000,
        maxPendingBytes: options.jsonWorker?.maxPendingBytes ?? 64 * 1024 * 1024,
        timeoutMs: options.jsonWorker?.timeoutMs ?? 30_000,
        maxRespawns: options.jsonWorker?.maxRespawns ?? 5,
        unref: options.jsonWorker?.unref !== false,
      },
      stringifyWorker: {
        enabled: !!options.stringifyWorker?.enabled,
        asyncThresholdBytes: options.stringifyWorker?.asyncThresholdBytes ?? 64 * 1024,
        poolSize: options.stringifyWorker?.poolSize ?? 2,
        maxPending: options.stringifyWorker?.maxPending ?? 2000,
        maxPendingBytes: options.stringifyWorker?.maxPendingBytes ?? 64 * 1024 * 1024,
        timeoutMs: options.stringifyWorker?.timeoutMs ?? 30_000,
        unref: options.stringifyWorker?.unref !== false,
      },
      compression: {
        enabled: !!compression.enabled,
        algorithm: compression.algorithm || COMPRESSION_ALGO.DEFLATE,
        thresholdBytes: compression.thresholdBytes ?? 1024,
        level: compression.level ?? 6,
        maxInputBytes: compression.maxInputBytes ?? (options.maxFrameSize ?? 8 * 1024 * 1024),
        maxInflateBytes: compression.maxInflateBytes ?? (options.maxFrameSize ?? 8 * 1024 * 1024),
        maxRatio: compression.maxRatio ?? 100,
        ratioGraceBytes: compression.ratioGraceBytes ?? 64 * 1024,
        maxConcurrent: compression.maxConcurrent ?? 4,
        maxQueued: compression.maxQueued ?? 256,
        timeoutMs: compression.timeoutMs ?? 10_000,
        advertise: compression.advertise !== false,
      },
      protocol: {
        wireFormat: protocol.wireFormat || 'object',
        maxEventNameLength: protocol.maxEventNameLength ?? 128,
        reservedEventPrefixes: protocol.reservedEventPrefixes ?? ['__rn:'],
        reservedEvents: protocol.reservedEvents ? new Set(protocol.reservedEvents) : new Set(['__rn:hello', '__rn:hello_ack']),
        maxEventsPerSecond: protocol.maxEventsPerSecond ?? 0,
        maxBytesPerSecond: protocol.maxBytesPerSecond ?? 0,
        maxPendingAcks: protocol.maxPendingAcks ?? 10_000,
        maxRoomsPerSocket: protocol.maxRoomsPerSocket ?? 0,
        handlerMode: protocol.handlerMode || 'serial',
        maxConcurrentHandlers: protocol.maxConcurrentHandlers ?? 1,
        onViolation: protocol.onViolation || 'disconnect',
        allowEvent: protocol.allowEvent,
      },
      observability: {
        enabled: !!observability.enabled,
        metricsPrefix: observability.metricsPrefix || 'rawnode_tcp_',
        maxLabelsPerMetric: observability.maxLabelsPerMetric || 1024,
        maxLabelLength: observability.maxLabelLength || 128,
        historyLimit: observability.historyLimit || 256,
        logProtocolErrors: observability.logProtocolErrors !== false,
      },
      heartbeat: {
        enabled: !!options.heartbeat?.enabled,
        intervalMs: options.heartbeat?.intervalMs ?? 25_000,
        timeoutMs: options.heartbeat?.timeoutMs ?? 60_000,
      },
    };

    this.log = this.options.logger;
    this.rooms = new RoomManager({ maxRooms: options.maxRooms, maxRoomsPerSocket: this.options.protocol.maxRoomsPerSocket });
    this.presence = new PresenceManager({ rooms: this.rooms, distributed: options.distributedPresence });
    this.roomPolicy = options.roomPolicy || null;
    this._rawToSocket = new WeakMap();
    this._idToSocket = new Map();
    this._parsers = new WeakMap();
    this._writers = new WeakMap();
    this._ingress = new WeakMap();
    this._ctx = new WeakMap();
    this._server = null;
    this._middleware = [];
    this._messageMiddleware = [];
    this._handlers = new Map();
    this._schemas = new Map();
    this._namespaces = new Map();
    this._roomSizes = new Map();
    this._activeHandlers = new Set();
    this._draining = false;
    this._closed = false;
    this._ownedMemoryBudget = new MemoryBudget({ name: 'tcp-socket-skin', maxBytes: this.options.maxGlobalBufferedBytes });
    this.memoryBudget = this._ownedMemoryBudget;
    this.compressionBudget = new CompressionBudget({ ...this.options.compression, unrefTimers: this.options.unrefTimers });
    this.negotiator = new ProtocolNegotiator({ versions: [3, 2, 1], capabilities: [CAPABILITY.TYPED_COMPRESSION, CAPABILITY.CANCELLATION, CAPABILITY.DEADLINES, CAPABILITY.HEARTBEAT], compression: [COMPRESSION_ALGO.NONE, this.options.compression.algorithm] });
    this.middlewarePipeline = new MiddlewarePipeline({ container: options.container, aliases: options.middlewareAliases });
    this.metrics = this.options.observability.enabled ? new MetricsRegistry({ prefix: this.options.observability.metricsPrefix, maxLabelsPerMetric: this.options.observability.maxLabelsPerMetric, maxLabelLength: this.options.observability.maxLabelLength }) : null;
    this.flightRecorder = new TcpFlightRecorder({ limit: this.options.observability.historyLimit });
    this._clusterHandlers = [];
    if (this.options.clusterBroadcast) this._installClusterHandlers();
  }

  attachServerResources(resources = {}) { this._server = resources.server || this._server; if (resources.memoryBudget) this.memoryBudget = resources.memoryBudget; return this; }
  use(fn) { if (typeof fn !== 'function') throw new TypeError('middleware must be a function'); this._middleware.push(fn); return this; }
  useMessage(fn) { if (typeof fn !== 'function' && typeof fn !== 'string') throw new TypeError('message middleware must be a function or alias'); this._messageMiddleware.push(fn); return this; }
  schema(event, schemaOrFn) { const validator = compileSchema(schemaOrFn); if (validator) this._schemas.set(String(event), validator); return this; }
  handle(event, handler, options = {}) { if (typeof handler !== 'function' && typeof handler !== 'string' && typeof handler?.handle !== 'function') throw new TypeError('TCP handler must be callable'); this._handlers.set(String(event), { handler, middleware: options.middleware || [], policy: options.policy || null, timeoutMs: options.timeoutMs, metadata: options.metadata || null }); if (options.schema) this.schema(event, options.schema); return this; }
  onEvent(event, handler, options = {}) { return this.handle(event, handler, options); }
  group(prefix, options, callback) { if (typeof options === 'function') { callback = options; options = {}; } const api = { handle: (event, handler, config = {}) => this.handle(`${prefix}${event}`, handler, { ...config, middleware: [...(options?.middleware || []), ...(config.middleware || [])] }), schema: (event, value) => this.schema(`${prefix}${event}`, value) }; callback(api); return this; }
  of(name) { const normalized = String(name || '/'); let namespace = this._namespaces.get(normalized); if (!namespace) { namespace = new Namespace(this, normalized); this._namespaces.set(normalized, namespace); } return namespace; }
  to(room) { return new BroadcastOperator(this).to(room); }
  except(room) { return new BroadcastOperator(this).except(room); }

  metricsSnapshot() { if (!this.metrics) return null; const snapshot = this.metrics.snapshot(); snapshot.rooms = Object.fromEntries(this._roomSizes); return snapshot; }
  getSocket(id) { return this._idToSocket.get(String(id)) || null; }
  get connections() { return this._idToSocket.size; }
  sockets() { return Array.from(this._idToSocket.values()); }
  eventsSnapshot() {
    const registered = Array.from(this._handlers, ([event, value]) => ({
      event,
      middleware: value.middleware?.length || 0,
      policy: !!value.policy,
      timeoutMs: value.timeoutMs ?? this.options.messageTimeoutMs,
      schema: this._schemas.has(event),
      metadata: value.metadata || null,
    }));
    const listeners = this.eventNames()
      .filter((event) => typeof event === 'string' && !['connection', 'disconnect', 'error'].includes(event))
      .map((event) => ({ event, listeners: this.listenerCount(event) }));
    return { registered, listeners, namespaces: Array.from(this._namespaces.keys()) };
  }

  _installClusterHandlers() {
    const room = (message) => { if (!this._clusterMessageAllowed(message) || !message.room || !message.event) return; this.localTo(message.room, message.event, message.data); };
    const global = (message) => { if (!this._clusterMessageAllowed(message) || !message.event) return; this._broadcastLocal(message.event, message.data); };
    const enterprise = (message) => { if (!this._clusterMessageAllowed(message)) return; const operator = new BroadcastOperator(this, { rooms: message.rooms || [], exceptRooms: message.exceptRooms || [] }); for (const id of message.exceptSocketIds || []) { const socket = this.getSocket(id); if (socket) operator.exceptSockets.add(socket); } this._broadcastWithOperator(operator, message.event, message.data, { cluster: false }); };
    clusterIpc.on('TCP:ROOM_EMIT', room); clusterIpc.on('TCP:GLOBAL_EMIT', global); clusterIpc.on('TCP:BROADCAST', enterprise);
    this._clusterHandlers.push(['TCP:ROOM_EMIT', room], ['TCP:GLOBAL_EMIT', global], ['TCP:BROADCAST', enterprise]);
  }
  _clusterMessageAllowed(message) { return !message?.__namespace || message.__namespace === this.options.clusterNamespace; }

  broadcast(event, data) { const count = this._broadcastLocal(event, data); if (this.options.clusterBroadcast) publishToCluster({ cmd: 'TCP:GLOBAL_EMIT', event, data, __namespace: this.options.clusterNamespace }); return count; }
  localTo(room, event, data) { return this._broadcastWithOperator(new BroadcastOperator(this).to(room), event, data, { cluster: false }); }
  _broadcastLocal(event, data) { return this._broadcastWithOperator(new BroadcastOperator(this), event, data, { cluster: false }); }
  _broadcastWithOperator(operator, event, data, options = {}) {
    const targets = new Set();
    if (operator.rooms.size === 0) for (const socket of this._idToSocket.values()) targets.add(socket);
    else for (const room of operator.rooms) for (const socket of this.rooms.getSockets(room)) targets.add(socket);
    for (const room of operator.exceptRooms) for (const socket of this.rooms.getSockets(room)) targets.delete(socket);
    for (const socket of operator.exceptSockets) targets.delete(socket);
    for (const socket of targets) this._sendEvent(socket, event, data);
    if (options.cluster !== false && this.options.clusterBroadcast) publishToCluster({ cmd: 'TCP:BROADCAST', event, data, rooms: Array.from(operator.rooms), exceptRooms: Array.from(operator.exceptRooms), exceptSocketIds: Array.from(operator.exceptSockets, (socket) => socket.id), __namespace: this.options.clusterNamespace });
    return targets.size;
  }

  async _joinRoom(socket, room) { if (this.roomPolicy) await this.roomPolicy.join?.(socket, room, socket.context || {}); const joined = this.rooms.join(socket, room); if (joined) { await this.presence.distributed?.join?.(room, socket.id, { tenantId: socket.context?.tenantId }); this._onRoomJoin(room); } return joined; }
  _joinRoomSync(socket, room) { if (this.roomPolicy?.allows) { const result = this.roomPolicy.allows('room.join', room, { socket }); if (isPromise(result)) throw new Error('Async room policy requires socket.joinAsync()'); if (!result) throw new Error('TCP_ROOM_FORBIDDEN'); } const joined = this.rooms.join(socket, room); if (joined) this._onRoomJoin(room); return joined; }
  async _leaveRoom(socket, room) { if (this.roomPolicy) await this.roomPolicy.leave?.(socket, room, socket.context || {}); const left = this.rooms.leave(socket, room); if (left) { await this.presence.distributed?.leave?.(room, socket.id); this._onRoomLeave(room); } return left; }
  _leaveRoomSync(socket, room) { const left = this.rooms.leave(socket, room); if (left) this._onRoomLeave(room); return left; }
  _onRoomJoin(room) { const size = this.rooms.size(room); this._roomSizes.set(String(room), size); this.metrics?.setBy('room_members', room, size); }
  _onRoomLeave(room) { const size = this.rooms.size(room); if (size <= 0) { this._roomSizes.delete(String(room)); this.metrics?.delBy('room_members', room); } else { this._roomSizes.set(String(room), size); this.metrics?.setBy('room_members', room, size); } }

  disconnect(socket, reason = 'server disconnect') { if (!socket?.raw) return; try { this._sendControl(socket, { t: 'disconnect', reason }); } catch {} try { socket.raw.end(); } catch {} const timer = setTimeout(() => { if (!socket.raw.destroyed) socket.raw.destroy(); }, 1000); timer.unref?.(); }

  async onConnection(rawSocket, server, context) {
    if (this._draining || this._closed) throw new Error('TCP_SKIN_DRAINING');
    this._server = server || this._server; if (context) this._ctx.set(rawSocket, context);
    const socket = new TcpSocket(rawSocket, this, context);
    socket._outChain = Promise.resolve();
    socket._rate = { ts: Date.now(), count: 0, bytes: 0 };
    socket._compression = { active: false, algorithm: COMPRESSION_ALGO.NONE, mode: 'none', typed: false };
    socket._messageControllers = new Map();
    this._rawToSocket.set(rawSocket, socket); this._idToSocket.set(socket.id, socket);

    const writer = new WriteQueue(rawSocket, { maxQueueBytes: this.options.maxQueueBytesPerSocket, maxQueueItems: this.options.maxQueueItemsPerSocket, maxSocketWritableBytes: this.options.maxSocketWritableBytes, overflow: this.options.overflow, memoryBudget: this.memoryBudget });
    socket._writer = writer; this._writers.set(rawSocket, writer);
    writer.on('backpressure', (snapshot) => { this.metrics?.inc('backpressure_entered_total'); this.flightRecorder.record('backpressure:entered', { socketId: socket.id, snapshot }); this.emit('backpressure', socket, snapshot); });
    writer.on('drain', (snapshot) => { this.metrics?.inc('backpressure_released_total'); this.emit('drain', socket, snapshot); });
    writer.on('overflow', (error) => { this.metrics?.inc('outbound_overflows_total'); this.emit('capacityError', error, socket); });

    const ingress = new IngressController(rawSocket, {
      maxFrames: this.options.maxIngressFramesPerSocket,
      maxBytes: this.options.maxIngressBytesPerSocket,
      highWaterBytes: this.options.ingressHighWaterBytes,
      lowWaterBytes: this.options.ingressLowWaterBytes,
      maxConcurrent: this.options.protocol.handlerMode === 'parallel' ? this.options.protocol.maxConcurrentHandlers : 1,
      overflow: this.options.overflow,
      memoryBudget: this.memoryBudget,
    });
    socket._ingress = ingress; this._ingress.set(rawSocket, ingress);
    ingress.on('paused', () => this.metrics?.inc('ingress_paused_total'));
    ingress.on('overflow', (error) => { this.metrics?.inc('ingress_overflows_total'); this.emit('capacityError', error, socket); });
    ingress.on('error', (error) => this._protocolViolation(socket, 'FRAME_HANDLER_ERROR', { message: error?.message }));

    const parser = new FrameParser({ mode: 'auto', maxFrameSize: this.options.maxFrameSize, onFrame: (payload, type, meta) => this._enqueueFrame(socket, payload, type, meta) });
    this._parsers.set(rawSocket, parser);
    this.metrics?.inc('connections_total'); this.metrics?.addGauge('connections_active', 1);
    this._joinRoomSync(socket, socket.id);
    await this._runConnectionMiddleware(socket);

    if (this.options.compression.enabled && this.options.compression.advertise) {
      this._sendControl(socket, this.negotiator.hello({ v: 2, features: { compression: { algorithms: [this.options.compression.algorithm], thresholdBytes: this.options.compression.thresholdBytes, typed: true } }, limits: { maxFrameSize: this.options.maxFrameSize, maxPendingAcks: this.options.protocol.maxPendingAcks } }));
    }
    if (this.options.heartbeat.enabled) this._startHeartbeat(socket);
    await this._emitListeners('connection', [socket], { localOnly: true, awaitHandlers: false });
    socket._emitLocal('connect'); this.flightRecorder.record('connection', { socketId: socket.id, ip: socket.ip });
  }

  async onDisconnect(rawSocket) {
    const socket = this._rawToSocket.get(rawSocket); if (!socket) return;
    socket.connected = false; this.metrics?.inc('disconnects_total'); this.metrics?.addGauge('connections_active', -1);
    if (socket._heartbeatTimer) clearInterval(socket._heartbeatTimer);
    socket._ingress?.close(); socket._writer?.close();
    for (const controller of socket._messageControllers?.values() || []) controller.abort(new Error('CONNECTION_CLOSED'));
    for (const room of this.rooms.getRooms(socket)) this._leaveRoomSync(socket, room);
    socket._clearAcks();
    this._rawToSocket.delete(rawSocket); this._idToSocket.delete(socket.id); this._parsers.delete(rawSocket); this._writers.delete(rawSocket); this._ingress.delete(rawSocket);
    await this._emitListeners('disconnect', [socket], { localOnly: true, awaitHandlers: false }); socket._emitLocal('disconnect'); this.flightRecorder.record('disconnect', { socketId: socket.id });
  }

  onData(rawSocket, chunk) { const parser = this._parsers.get(rawSocket); if (!parser) return; this.metrics?.inc('bytes_in_total', chunk.length); return parser.push(chunk); }

  async _runConnectionMiddleware(socket) {
    if (!this._middleware.length) return;
    let timer = null;
    const run = async () => {
      for (const fn of this._middleware) {
        await new Promise((resolve, reject) => {
          let completed = false;
          const next = (error) => { if (completed) return reject(new Error('TCP_MIDDLEWARE_DOUBLE_NEXT')); completed = true; error ? reject(error) : resolve(); };
          try { const result = fn.length >= 2 ? fn(socket, next) : fn(socket); if (isPromise(result)) result.then(() => { if (!completed) next(); }, next); else if (fn.length < 2) next(); } catch (error) { next(error); }
        });
      }
    };
    try {
      await Promise.race([run(), timerPromise(this.options.handshakeTimeoutMs, { code: 'TCP_HANDSHAKE_TIMEOUT', message: 'TCP handshake timed out', unrefTimers: this.options.unrefTimers, onTimer: (value) => { timer = value; } })]);
    } finally { if (timer) clearTimeout(timer); }
  }

  _enqueueFrame(socket, payload, type, meta) {
    if (!socket?.connected || socket.raw.destroyed || this._draining) return false;
    return socket._ingress.enqueue(payload, type, (body, frameType) => this._handleFrameAsync(socket, body, frameType), { connectionId: socket.id, ...meta });
  }

  async _handleControl(socket, message) {
    if (!isPlainObject(message) || typeof message.t !== 'string') return this._protocolViolation(socket, 'BAD_CONTROL_SHAPE');
    if (message.t === 'hello') {
      const requested = typeof message.compression === 'string' ? message.compression : (Array.isArray(message.compression) ? message.compression.find((value) => value === this.options.compression.algorithm) : null);
      const peerCapabilities = new Set(message.capabilities || []);
      const typed = peerCapabilities.has(CAPABILITY.TYPED_COMPRESSION) || message.features?.compression?.typed === true;
      if (this.options.compression.enabled && requested === this.options.compression.algorithm) {
        socket._compression = { active: true, algorithm: requested, mode: typed ? 'typed' : 'legacy', typed };
        this.metrics?.inc('compression_enabled_total'); this.metrics?.countBy('compression_mode', socket._compression.mode);
      }
      this._sendControl(socket, { t: 'hello_ack', v: 2, protocol: { version: typed ? 2 : 1 }, capabilities: typed ? [CAPABILITY.TYPED_COMPRESSION, CAPABILITY.CANCELLATION, CAPABILITY.DEADLINES] : [], compression: socket._compression.active ? socket._compression.algorithm : COMPRESSION_ALGO.NONE, compressionMode: socket._compression.mode });
      return;
    }
    if (message.t === 'ping') { this._sendControl(socket, { t: 'pong', ts: message.ts || Date.now() }); return; }
    if (message.t === 'pong') { socket._lastPongAt = Date.now(); return; }
    if (message.t === 'cancel') { const controller = socket._messageControllers?.get(String(message.id)); controller?.abort(new Error(message.reason || 'PEER_CANCELLED')); return; }
    await this._emitListeners('control', [socket, message], { awaitHandlers: true });
  }

  async _handleFrameAsync(socket, payload, type) {
    this.metrics?.inc('frames_in_total');
    if (type === FRAME_TYPE.CONTROL) {
      try { return await this._handleControl(socket, await parseJsonBuffer(payload, { worker: { enabled: false } })); }
      catch (error) { return this._protocolViolation(socket, 'BAD_CONTROL_JSON', { message: error?.message }); }
    }
    if (![FRAME_TYPE.JSON, FRAME_TYPE.COMPRESSED_JSON].includes(type)) { await this._emitListeners('frame', [socket, type, payload], { awaitHandlers: true }); return; }

    let decoded = payload;
    if (type === FRAME_TYPE.COMPRESSED_JSON) {
      if (!socket._compression?.active) return this._protocolViolation(socket, 'UNNEGOTIATED_COMPRESSION');
      try { decoded = await this._decompress(socket, payload); } catch (error) { return this._protocolViolation(socket, 'DECOMPRESS_FAILED', { message: error?.message }); }
    } else if (socket._compression?.active && socket._compression.mode === 'legacy') {
      try { decoded = await this._decompress(socket, payload); }
      catch { decoded = payload; this.metrics?.inc('legacy_compression_plain_fallback_total'); }
    }

    let packet;
    try { packet = await parseJsonBuffer(decoded, { worker: this.options.jsonWorker, signal: socket.context?.signal }); }
    catch (error) { return this._protocolViolation(socket, 'BAD_JSON', { message: error?.message }); }
    const isArrayPacket = Array.isArray(packet);
    let event; let data; let ackRequestId = null; let ackResponseId = null; let deadline = null; let messageId = null;
    if (isArrayPacket) { event = packet[0]; data = packet[1]; }
    else if (isPlainObject(packet)) { event = packet.e || packet.event; data = packet.d ?? packet.data; ackRequestId = packet.i ?? packet.ackId; ackResponseId = packet.a ?? packet.ack; deadline = packet.deadline ?? packet.m?.deadline ?? null; messageId = packet.mid ?? packet.messageId ?? ackRequestId ?? null; }
    else return this._protocolViolation(socket, 'BAD_PACKET_SHAPE');

    if (!isArrayPacket && ackResponseId != null) { if (!socket._handleAck(String(ackResponseId), data)) this.metrics?.inc('unknown_acks_total'); else this.metrics?.inc('acks_in_total'); return; }
    if (typeof event !== 'string' || !event) return this._protocolViolation(socket, 'MISSING_EVENT');
    const eventCheck = validateEventName(event, this.options.protocol); if (!eventCheck.ok) return this._protocolViolation(socket, eventCheck.reason, { event });
    if (!this._consumeRate(socket, decoded.length)) return this._protocolViolation(socket, 'RATE_LIMIT');
    const validator = this._schemas.get(event); if (validator) { let valid = false; try { valid = !!(await validator(data)); } catch {} if (!valid) return this._protocolViolation(socket, 'SCHEMA_INVALID', { event }); }
    if (deadline && Number(deadline) <= Date.now()) return this._protocolViolation(socket, 'MESSAGE_DEADLINE_EXCEEDED', { event });

    this.metrics?.inc('events_in_total'); this.metrics?.countBy('events_in_by_name', event); this.flightRecorder.record('message:received', { socketId: socket.id, event, bytes: decoded.length });
    let ackUsed = false;
    const ack = ackRequestId != null ? async (responseData) => { if (ackUsed) return false; ackUsed = true; this.metrics?.inc('acks_out_total'); await this._sendPacketAsync(socket, { a: ackRequestId, d: responseData }); return true; } : null;
    const controller = new AbortController(); const id = String(messageId ?? `${Date.now()}:${Math.random()}`); socket._messageControllers.set(id, controller);
    const timeoutMs = deadline ? Math.max(1, Number(deadline) - Date.now()) : this.options.messageTimeoutMs;
    const context = { socket, event, data, ack, packet, connection: socket.context, signal: controller.signal, timeoutMs, container: socket.context?.scope || null, metadata: this._handlers.get(event)?.metadata || null };
    const actual = tcpAsyncContext.run({ connection: socket.context, message: context }, () => this._dispatchEvent(context));
    this._activeHandlers.add(actual);
    let timer = null;
    if (timeoutMs > 0) { timer = setTimeout(() => { controller.abort(new TcpTimeoutError('TCP message handler timed out', { code: 'TCP_MESSAGE_TIMEOUT', event, connectionId: socket.id })); this.emit('handlerTimeout', socket, event); if (this.options.protocol.onViolation === 'disconnect') this.disconnect(socket, 'message timeout'); }, timeoutMs); if (this.options.unrefTimers) timer.unref?.(); }
    try { await actual; this.metrics?.inc('events_handled_total'); this.flightRecorder.record('message:handled', { socketId: socket.id, event }); }
    catch (error) { this.metrics?.inc('handler_errors_total'); this.flightRecorder.record('message:failed', { socketId: socket.id, event, code: error?.code, message: error?.message }); this.emit('handlerError', error, socket, event); }
    finally { if (timer) clearTimeout(timer); socket._messageControllers.delete(id); this._activeHandlers.delete(actual); }
  }

  async _dispatchEvent(context) {
    const registration = this._handlers.get(context.event);
    if (registration) {
      if (registration.policy) {
        const allowed = typeof registration.policy === 'function' ? await registration.policy(context) : await registration.policy.allows?.(context.event, context.data, context);
        if (!allowed) throw new TcpProtocolError('Event policy denied', { code: 'TCP_EVENT_FORBIDDEN', event: context.event, connectionId: context.socket.id });
      }
      await this.middlewarePipeline.run([...this._messageMiddleware, ...registration.middleware], context, async () => {
        let handler = registration.handler;
        if (typeof handler === 'string') handler = context.container?.resolve?.(handler);
        if (typeof handler === 'function' && handler.prototype?.handle) handler = context.container?.resolve?.(handler) || new handler();
        if (typeof handler?.handle === 'function') return handler.handle(context.data, context.socket, context.ack, context);
        return handler(context.socket, context.data, context.ack, context);
      });
    } else if (this._messageMiddleware.length) {
      await this.middlewarePipeline.run(this._messageMiddleware, context, async () => {});
    }
    await this._emitListeners(context.event, [context.socket, context.data, context.ack], { awaitHandlers: true });
    await this._emitSocketListeners(context.socket, context.event, [context.data, context.ack]);
  }

  async _emitListeners(event, args, options = {}) {
    const listeners = this.rawListeners(event);
    if (!listeners.length) return [];
    const invoke = async (listener) => listener.apply(this, args);
    if (options.awaitHandlers === false) { for (const listener of listeners) Promise.resolve().then(() => invoke(listener)).catch((error) => this.emit('handlerError', error, args[0], event)); return []; }
    if (this.options.protocol.handlerMode === 'parallel') return Promise.allSettled(listeners.map(invoke));
    const results = []; for (const listener of listeners) results.push(await invoke(listener)); return results;
  }
  async _emitSocketListeners(socket, event, args) { const listeners = socket.rawListeners(event); if (this.options.protocol.handlerMode === 'parallel') return Promise.allSettled(listeners.map((listener) => listener.apply(socket, args))); const out = []; for (const listener of listeners) out.push(await listener.apply(socket, args)); return out; }

  _consumeRate(socket, bytes) {
    const maxEvents = this.options.protocol.maxEventsPerSecond; const maxBytes = this.options.protocol.maxBytesPerSecond;
    if (maxEvents <= 0 && maxBytes <= 0) return true;
    const now = Date.now(); if (!socket._rate || now - socket._rate.ts >= 1000) socket._rate = { ts: now, count: 0, bytes: 0 };
    socket._rate.count++; socket._rate.bytes += bytes;
    return (maxEvents <= 0 || socket._rate.count <= maxEvents) && (maxBytes <= 0 || socket._rate.bytes <= maxBytes);
  }

  async _decompress(socket, payload) {
    const started = performance.now();
    const output = await this.compressionBudget.run(() => decompress(socket._compression.algorithm, payload, { maxInputBytes: this.options.compression.maxInputBytes, maxOutputBytes: this.options.compression.maxInflateBytes, maxRatio: this.options.compression.maxRatio, ratioGraceBytes: this.options.compression.ratioGraceBytes, timeoutMs: this.options.compression.timeoutMs, signal: socket.context?.signal, unrefTimers: this.options.unrefTimers }));
    this.metrics?.inc('compressed_bytes_in_total', payload.length); this.metrics?.inc('decompressed_bytes_in_total', output.length); this.metrics?.observe('decompression_duration_ms', performance.now() - started); return output;
  }

  _protocolViolation(socket, code, meta = null) {
    this.metrics?.inc('protocol_violations_total'); this.metrics?.countBy('protocol_violations_by_code', code); this.flightRecorder.record('protocol:violation', { socketId: socket?.id, code, meta });
    if (this.options.observability.logProtocolErrors) this.log.warn?.('[tcp] protocol violation', { code, socketId: socket?.id, ip: socket?.ip, meta: meta || undefined });
    this.emit('protocolError', socket, code, meta);
    if (this.options.protocol.onViolation !== 'drop') this.disconnect(socket, code);
  }

  _sendEvent(socket, event, data, ackCallback = null) {
    if (!socket?.connected) return false;
    const useArray = this.options.protocol.wireFormat === 'array'; let packet = useArray ? [event, data] : { e: event, d: data };
    if (typeof ackCallback === 'function') { if (useArray) packet = { e: event, d: data }; try { packet.i = socket._trackAck(ackCallback, this.options.ackTimeoutMs); } catch (error) { this.emit('capacityError', error, socket); return false; } this.metrics?.inc('acks_out_total'); }
    this.metrics?.inc('events_out_total'); this.metrics?.countBy('events_out_by_name', event);
    this._sendPacket(socket, packet); return true;
  }
  _sendEventAsync(socket, event, data) { this.metrics?.inc('events_out_total'); this.metrics?.countBy('events_out_by_name', event); return this._sendPacketAsync(socket, this.options.protocol.wireFormat === 'array' ? [event, data] : { e: event, d: data }); }
  _sendControl(socket, object) { if (!socket?.raw || socket.raw.destroyed) return false; const [header, body] = frameMessage(object, FRAME_TYPE.CONTROL); return this._writeFramed(socket, header, body); }
  _sendPacket(socket, packet) { this._sendPacketAsync(socket, packet).catch((error) => this._protocolViolation(socket, 'SEND_FAILED', { message: error?.message })); }
  _sendPacketAsync(socket, packet) {
    if (!socket?.raw || socket.raw.destroyed) return Promise.reject(new Error('TCP_SOCKET_CLOSED'));
    const operation = async () => {
      const raw = await stringifyJson(packet, { worker: this.options.stringifyWorker });
      let frameType = FRAME_TYPE.JSON; let body = raw;
      if (socket._compression?.active) {
        const typed = socket._compression.mode === 'typed';
        const should = typed ? shouldCompress(raw.length, this.options.compression.thresholdBytes) : true;
        if (should) {
          const started = performance.now();
          body = await this.compressionBudget.run(() => compress(socket._compression.algorithm, raw, { level: this.options.compression.level, maxInputBytes: this.options.compression.maxInputBytes, timeoutMs: this.options.compression.timeoutMs, signal: socket.context?.signal, unrefTimers: this.options.unrefTimers }));
          frameType = typed ? FRAME_TYPE.COMPRESSED_JSON : FRAME_TYPE.JSON;
          this.metrics?.inc('uncompressed_bytes_out_total', raw.length); this.metrics?.inc('compressed_bytes_out_total', body.length); this.metrics?.observe('compression_duration_ms', performance.now() - started);
        }
      }
      const [header, framedBody] = frameMessage(body, frameType);
      return this._writeFramedAsync(socket, header, framedBody);
    };
    socket._outChain = (socket._outChain || Promise.resolve()).then(operation);
    return socket._outChain;
  }

  _writeFramed(socket, header, body) {
    const raw = socket?.raw; const writer = raw ? this._writers.get(raw) : null; if (!writer) return false;
    const bytes = header.length + body.length; if (this._server?._trackBytesOut) this._server._trackBytesOut(raw, bytes); else { const context = this._ctx.get(raw); if (context) { context.bytesOut += bytes; context.lastActiveAt = Date.now(); } }
    this.metrics?.inc('bytes_out_total', bytes);
    return writer.write(header, body);
  }
  _writeFramedAsync(socket, header, body) {
    const raw = socket?.raw; const writer = raw ? this._writers.get(raw) : null; if (!writer) return Promise.reject(new Error('TCP_WRITER_MISSING'));
    const bytes = header.length + body.length; if (this._server?._trackBytesOut) this._server._trackBytesOut(raw, bytes); else { const context = this._ctx.get(raw); if (context) { context.bytesOut += bytes; context.lastActiveAt = Date.now(); } }
    this.metrics?.inc('bytes_out_total', bytes);
    return writer.writeAsync(header, body, { signal: socket.context?.signal });
  }

  _startHeartbeat(socket) {
    socket._lastPongAt = Date.now();
    socket._heartbeatTimer = setInterval(() => {
      if (!socket.connected) return;
      if (Date.now() - socket._lastPongAt > this.options.heartbeat.timeoutMs) return this.disconnect(socket, 'heartbeat timeout');
      this._sendControl(socket, { t: 'ping', ts: Date.now() });
    }, this.options.heartbeat.intervalMs);
    if (this.options.unrefTimers) socket._heartbeatTimer.unref?.();
  }

  beginDrain(options = {}) { if (this._draining) return; this._draining = true; for (const socket of this._idToSocket.values()) this._sendControl(socket, { t: 'server_draining', deadline: Date.now() + (options.timeoutMs || 10_000) }); this.emit('draining'); }
  async waitForIdle() { await Promise.allSettled([...Array.from(this._idToSocket.values(), (socket) => socket._ingress?.waitForIdle?.()), ...Array.from(this._idToSocket.values(), (socket) => socket._writer?.waitForIdle?.()), ...this._activeHandlers]); }
  pressure() {
    const sockets = Array.from(this._idToSocket.values()); const queuedBytes = sockets.reduce((sum, socket) => sum + (socket._writer?.bufferedBytes || 0) + (socket._ingress?.queuedBytes || 0), 0); const queuedFrames = sockets.reduce((sum, socket) => sum + (socket._ingress?.queuedFrames || 0), 0);
    return { connections: sockets.length, queuedBytes, queuedFrames, activeHandlers: this._activeHandlers.size, rooms: this.rooms.snapshot(), memoryBudget: this.memoryBudget.snapshot(), compression: this.compressionBudget.snapshot(), saturated: this.memoryBudget.maxBytes > 0 && this.memoryBudget.usedBytes >= this.memoryBudget.maxBytes };
  }
  health() { const pressure = this.pressure(); return { ok: !this._closed && !pressure.saturated, draining: this._draining, closed: this._closed, pressure }; }
  connectionsSnapshot(options = {}) { const limit = Math.max(1, Number(options.limit) || 1000); return Array.from(this._idToSocket.values()).slice(0, limit).map((socket) => ({ id: socket.id, ip: socket.ip, connected: socket.connected, rooms: this.rooms.getRooms(socket).length, pressure: socket.pressure() })); }
  ref() { for (const socket of this._idToSocket.values()) socket._heartbeatTimer?.ref?.(); return this; }
  unref() { for (const socket of this._idToSocket.values()) socket._heartbeatTimer?.unref?.(); return this; }
  async close() { if (this._closed) return; this._closed = true; this._draining = true; for (const [event, handler] of this._clusterHandlers) clusterIpc.off(event, handler); this._clusterHandlers.length = 0; await this.waitForIdle(); for (const socket of this._idToSocket.values()) { socket._ingress?.close(); socket._writer?.close(); if (socket._heartbeatTimer) clearInterval(socket._heartbeatTimer); } this.rooms.clear(); }
  async [Symbol.asyncDispose]() { await this.close(); }
}
