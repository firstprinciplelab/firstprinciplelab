// src/live/src/server/LiveProtocolRouter.js
'use strict';

import { LiveConnection } from './LiveConnection.js';
import {
  LIVE_PACKET,
  normalizeLivePacket,
  assertSupportedProtocol,
  tupleLivePacket,
} from '../protocol/LiveProtocol.js';

function safeCall(logger, fn) {
  Promise.resolve().then(fn).catch((error) => {
    try { logger?.error?.('[rawnode-live] protocol handler failed:', error?.stack || error?.message || error); } catch {}
  });
}

export class LiveProtocolRouter {
  constructor(runtime, options = {}) {
    this.runtime = runtime;
    this.logger = options.logger || runtime?.logger || console;
    this.maxPacketBytes = options.maxPacketBytes || runtime?.limits?.maxPacketBytes || 512 * 1024;
    this.attachments = new Set();
    this.attachedTransports = new WeakSet();
    this.closed = false;
  }

  attachWs(wsNamespaceOrIo) {
    return this._attach('ws', wsNamespaceOrIo, (room, event, payload) => {
      if (room) wsNamespaceOrIo.to(room).emit(event, payload);
      else wsNamespaceOrIo.emit(event, payload);
    });
  }

  attachTcp(tcpIo) {
    return this._attach('tcp', tcpIo, (room, event, payload) => {
      if (room) tcpIo.to(room).emit(event, payload);
      else tcpIo.broadcast?.(event, payload) || tcpIo.to?.(this.runtime.defaultRoom)?.emit?.(event, payload);
    });
  }

  _attach(transport, endpoint, broadcaster) {
    if (!endpoint || typeof endpoint.on !== 'function') return this;
    if (this.closed) throw Object.assign(new Error('Live protocol router is closed.'), { code: 'LIVE_ROUTER_CLOSED' });
    if (this.attachedTransports.has(endpoint)) return this;

    const onConnection = (socket) => {
      const connection = new LiveConnection({ transport, socket, logger: this.logger });
      this.runtime.onConnect(connection);
      const socketRecord = this._bindSocket(socket, connection, broadcaster);
      attachment.sockets.add(socketRecord);
    };

    const attachment = { endpoint, transport, onConnection, sockets: new Set() };
    endpoint.on('connection', onConnection);
    this.attachments.add(attachment);
    this.attachedTransports.add(endpoint);
    return this;
  }

  _bindSocket(socket, connection, broadcaster) {
    const listeners = [];
    let disconnected = false;
    const on = (event, handler) => {
      socket.on?.(event, handler);
      listeners.push([event, handler]);
    };
    const routeTuple = (type, payload) => this._route(connection, tupleLivePacket(type, payload), broadcaster);

    on(LIVE_PACKET.HELLO, (payload) => routeTuple(LIVE_PACKET.HELLO, payload));
    on(LIVE_PACKET.RESUME, (payload) => routeTuple(LIVE_PACKET.RESUME, payload));
    on(LIVE_PACKET.CANCEL, (payload) => routeTuple(LIVE_PACKET.CANCEL, payload));
    on(LIVE_PACKET.ACTION_STATUS, (payload) => routeTuple(LIVE_PACKET.ACTION_STATUS, payload));
    on(LIVE_PACKET.PING, (payload) => routeTuple(LIVE_PACKET.PING, payload));
    on(LIVE_PACKET.JOIN, (room) => routeTuple(LIVE_PACKET.JOIN, room));
    on(LIVE_PACKET.LEAVE, (room) => routeTuple(LIVE_PACKET.LEAVE, room));
    on(LIVE_PACKET.DISPATCH_SIGNAL, (payload) => routeTuple(LIVE_PACKET.DISPATCH_SIGNAL, payload));
    on(LIVE_PACKET.NAVIGATE, (payload) => routeTuple(LIVE_PACKET.NAVIGATE, payload));
    on(LIVE_PACKET.LIVE_ACTION, (payload) => routeTuple(LIVE_PACKET.LIVE_ACTION, payload));
    on(LIVE_PACKET.LIVE_BATCH, (payload) => routeTuple(LIVE_PACKET.LIVE_BATCH, payload));

    on('live:packet', (packet) => this._route(connection, packet, broadcaster));
    on('packet', (packet) => {
      try {
        const normalized = normalizeLivePacket(packet, { transport: connection.transport, maxBytes: this.maxPacketBytes });
        if (Object.values(LIVE_PACKET).includes(normalized.type)) this._route(connection, packet, broadcaster);
      } catch {}
    });

    const disconnect = (event = null) => {
      if (disconnected) return;
      disconnected = true;
      this.runtime.metrics?.inc?.('connections_closed_total', 1, { transport: connection.transport });
      safeCall(this.logger, () => this.runtime.onDisconnect?.(connection, event));
    };
    on('close', disconnect);
    on('disconnect', disconnect);

    return {
      socket,
      connection,
      dispose: () => {
        disconnect({ reason: 'router-dispose' });
        for (const [event, handler] of listeners) {
          try { socket.off?.(event, handler); } catch {}
          try { socket.removeListener?.(event, handler); } catch {}
        }
        listeners.length = 0;
      },
    };
  }

  _route(connection, packetInput, broadcaster) {
    safeCall(this.logger, async () => {
      const packet = normalizeLivePacket(packetInput, {
        transport: connection.transport,
        maxBytes: this.maxPacketBytes,
      });
      assertSupportedProtocol(packet);
      connection.clientSequence = Math.max(
        connection.clientSequence,
        Number(packet.meta?.sequence || packet.payload?.sequence || 0) || 0,
      );

      switch (packet.type) {
        case LIVE_PACKET.HELLO:
          return this.runtime.handleHello?.(connection, packet.payload, packet);
        case LIVE_PACKET.RESUME:
          return this.runtime.handleResume?.(connection, packet.payload, packet);
        case LIVE_PACKET.CANCEL:
          return this.runtime.handleCancel?.(connection, packet.payload, packet);
        case LIVE_PACKET.ACTION_STATUS:
          return this.runtime.handleActionStatus?.(connection, packet.payload, packet);
        case LIVE_PACKET.PING:
          return this.runtime.handlePing?.(connection, packet.payload, packet);
        case LIVE_PACKET.JOIN:
          return this.runtime.handleJoin(connection, packet.payload, packet);
        case LIVE_PACKET.LEAVE:
          return this.runtime.handleLeave(connection, packet.payload, packet);
        case LIVE_PACKET.DISPATCH_SIGNAL:
          return this.runtime.handleDispatchSignal(connection, packet.payload, broadcaster, packet);
        case LIVE_PACKET.NAVIGATE:
          return this.runtime.handleNavigate(connection, packet.payload, packet);
        case LIVE_PACKET.LIVE_ACTION:
          return this.runtime.handleLiveAction(connection, packet.payload, broadcaster, packet);
        case LIVE_PACKET.LIVE_BATCH:
          return this.runtime.handleLiveBatch?.(connection, packet.payload, broadcaster, packet);
        default:
          connection.send(LIVE_PACKET.ACK, {
            id: packet.id,
            status: 'rejected',
            error: `Unknown Live packet type: ${packet.type}`,
            code: 'LIVE_PACKET_TYPE_UNKNOWN',
          });
      }
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const attachment of this.attachments) {
      try { attachment.endpoint.off?.('connection', attachment.onConnection); } catch {}
      try { attachment.endpoint.removeListener?.('connection', attachment.onConnection); } catch {}
      for (const socket of attachment.sockets) socket.dispose();
      attachment.sockets.clear();
    }
    this.attachments.clear();
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      attachments: Object.freeze(Array.from(this.attachments, (entry) => ({
        transport: entry.transport,
        sockets: entry.sockets.size,
      }))),
    });
  }
}
