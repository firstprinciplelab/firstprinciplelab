'use strict';

// src/tcp/skins/socket/Protocol.js
import { EventEmitter } from 'node:events';
import { frameMessage, FRAME_TYPE } from '../../utils/Framer.js';
import { FrameParser } from '../../utils/FrameParser.js';
import { WriteQueue } from '../../utils/WriteQueue.js';
import { clusterIpc, publishToCluster } from '../../core/Cluster.js';

import RoomManager from './RoomManager.js';
import TcpSocket from './TcpSocket.js';

function noopLogger() {
  return { debug() {}, info() {}, warn() {}, error() {} };
}

export default class SocketSkin extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = {
      maxFrameSize: options.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? 16 * 1024 * 1024,
      ackTimeoutMs: options.ackTimeoutMs ?? 10_000,
      handshakeTimeoutMs: options.handshakeTimeoutMs ?? 10_000,

      // cluster broadcast: if true, room/global emits will fanout via Cluster.js
      clusterBroadcast: options.clusterBroadcast !== false,

      logger: options.logger || noopLogger()
    };

    this.log = this.options.logger;

    this.rooms = new RoomManager();

    this._rawToSocket = new WeakMap();  // raw -> TcpSocket
    this._idToSocket = new Map();       // id -> TcpSocket
    this._parsers = new WeakMap();      // raw -> FrameParser
    this._writers = new WeakMap();      // raw -> WriteQueue

    this._middleware = [];

    if (this.options.clusterBroadcast) {
      // Fanout messages from other workers
      clusterIpc.on('TCP:ROOM_EMIT', (msg) => {
        if (!msg || !msg.room || !msg.event) return;
        this.localTo(msg.room, msg.event, msg.data);
      });

      clusterIpc.on('TCP:GLOBAL_EMIT', (msg) => {
        if (!msg || !msg.event) return;
        this._broadcastLocal(msg.event, msg.data);
      });
    }
  }

  use(fn) {
    if (typeof fn !== 'function') throw new TypeError('middleware must be a function');
    this._middleware.push(fn);
    return this;
  }

  /**
   * Socket.io-like room targeting:
   * io.to('room').emit('event', data)
   */
  to(room) {
    return {
      emit: (event, data) => {
        this.localTo(room, event, data);
        if (this.options.clusterBroadcast) {
          publishToCluster({ cmd: 'TCP:ROOM_EMIT', room, event, data });
        }
      }
    };
  }

  /**
   * Local room broadcast ONLY (used by cluster fanout to avoid loops)
   */
  localTo(room, event, data) {
    if (!room) return;
    const sockets = this.rooms.getSockets(room);
    if (!sockets.length) return;

    // Pre-frame once for the entire room (huge win)
    const packet = { e: event, d: data };
    const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);

    for (const s of sockets) {
      this._writeFramed(s, h, b);
    }
  }

  /**
   * Broadcast to ALL sockets (local + cluster fanout)
   */
  broadcast(event, data) {
    this._broadcastLocal(event, data);
    if (this.options.clusterBroadcast) {
      publishToCluster({ cmd: 'TCP:GLOBAL_EMIT', event, data });
    }
  }

  _broadcastLocal(event, data) {
    const packet = { e: event, d: data };
    const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);

    for (const [, sock] of this._idToSocket) {
      this._writeFramed(sock, h, b);
    }
  }

  getSocket(id) {
    return this._idToSocket.get(id) || null;
  }

  disconnect(socket) {
    if (!socket || !socket.raw) return;
    try { socket.raw.end(); } catch {}
    try { socket.raw.destroy(); } catch {}
  }

  async onConnection(rawSocket, server, ctx) {
    // Build wrapper socket
    const sock = new TcpSocket(rawSocket, this, ctx);

    // Register
    this._rawToSocket.set(rawSocket, sock);
    this._idToSocket.set(sock.id, sock);

    // Writer (backpressure)
    const writer = new WriteQueue(rawSocket, {
      maxQueueBytes: this.options.maxQueueBytesPerSocket
    });
    this._writers.set(rawSocket, writer);

    // Parser (streaming)
    const parser = new FrameParser({
      mode: 'auto',
      maxFrameSize: this.options.maxFrameSize,
      onFrame: (payload, type) => this._handleFrame(sock, payload, type)
    });
    this._parsers.set(rawSocket, parser);

    // Optional: auto-join socket.id room (common pattern)
    sock.join(sock.id);

    // Run middleware with handshake timeout
    await this._runMiddlewareWithTimeout(sock);

    // Emit connection events
    this.emit('connection', sock);
    sock._emitLocal('connect');
  }

  onDisconnect(rawSocket) {
    const sock = this._rawToSocket.get(rawSocket);
    if (!sock) return;

    sock.connected = false;

    // Cleanup rooms + acks + maps
    try { this.rooms.leaveAll(sock); } catch {}
    try { sock._clearAcks(); } catch {}

    this._rawToSocket.delete(rawSocket);
    this._idToSocket.delete(sock.id);
    this._parsers.delete(rawSocket);
    this._writers.delete(rawSocket);

    this.emit('disconnect', sock);
    sock._emitLocal('disconnect');
  }

  onData(rawSocket, chunk) {
    const parser = this._parsers.get(rawSocket);
    if (!parser) return;
    parser.push(chunk);
  }

  async _runMiddlewareWithTimeout(sock) {
    const timeoutMs = this.options.handshakeTimeoutMs;

    if (!this._middleware.length) return;

    let timeout = null;
    const timeoutP = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('HANDSHAKE_TIMEOUT')), timeoutMs);
      timeout.unref?.();
    });

    const runP = (async () => {
      for (const fn of this._middleware) {
        await new Promise((resolve, reject) => {
          let done = false;

          const next = (err) => {
            if (done) return;
            done = true;
            err ? reject(err) : resolve();
          };

          try {
            // Support (socket,next) and async (socket)
            const r = fn.length >= 2 ? fn(sock, next) : fn(sock);
            if (r && typeof r.then === 'function') r.then(() => next()).catch(next);
            else if (fn.length < 2) next();
          } catch (e) {
            next(e);
          }
        });
      }
    })();

    try {
      await Promise.race([runP, timeoutP]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  _handleFrame(sock, payloadBuf, type) {
    // Only JSON frames currently drive the Socket skin protocol
    if (type !== FRAME_TYPE.JSON) {
      // You can optionally emit 'binary' etc
      this.emit('frame', sock, type, payloadBuf);
      return;
    }

    let packet;
    try {
      packet = JSON.parse(payloadBuf.toString('utf-8'));
    } catch (e) {
      this.emit('protocolError', sock, e);
      // Hard-fail invalid JSON (prevents junk flooding)
      return this.disconnect(sock);
    }

    // Support old + new field names:
    const event = packet.e || packet.event;
    const data = packet.d ?? packet.data;

    const ackRequestId = packet.i ?? packet.ackId; // server should ack this
    const ackResponseId = packet.a ?? packet.ack;  // this is an ack to something we sent

    // Incoming ack response
    if (ackResponseId != null) {
      return sock._handleAck(ackResponseId, data);
    }

    // Incoming event
    if (typeof event !== 'string' || !event) return;

    const ackFn = (ackRequestId != null)
      ? (responseData) => {
          const ackPacket = { a: ackRequestId, d: responseData };
          const [h, b] = frameMessage(ackPacket, FRAME_TYPE.JSON);
          this._writeFramed(sock, h, b);
        }
      : null;

    // Emit at IO level (compat with your old API)
    this.emit(event, sock, data, ackFn);

    // Also emit on socket itself (new ergonomic API)
    sock._emitLocal(event, data, ackFn);
  }

  _sendEvent(sock, event, data, ack) {
    if (!sock || !sock.raw || sock.raw.destroyed) return;

    let ackId = null;
    if (typeof ack === 'function') {
      ackId = sock._trackAck(ack, this.options.ackTimeoutMs);
    }

    const packet = ackId ? { e: event, d: data, i: ackId } : { e: event, d: data };
    const [h, b] = frameMessage(packet, FRAME_TYPE.JSON);
    this._writeFramed(sock, h, b);
  }

  _writeFramed(sock, header, body) {
    if (!sock || !sock.raw || sock.raw.destroyed) return;

    const writer = this._writers.get(sock.raw);
    if (!writer) return;

    // Track bytesOut if server ctx exists
    if (sock.context) sock.context.bytesOut += (header.length + body.length);

    writer.write(header, body);
  }
}
