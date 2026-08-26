// src/live/src/server/LiveProtocolRouter.js
'use strict';

import { LiveConnection } from './LiveConnection.js';
import { LIVE_PACKET, normalizeLivePacket, assertSupportedProtocol, tupleLivePacket } from '../protocol/LiveProtocol.js';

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
  }

  attachWs(wsNamespaceOrIo) {
    const runtime = this.runtime;
    const broadcaster = (room, event, payload) => {
      if (room) wsNamespaceOrIo.to(room).emit(event, payload);
      else wsNamespaceOrIo.emit(event, payload);
    };

    wsNamespaceOrIo.on('connection', (socket) => {
      const conn = new LiveConnection({ transport: 'ws', socket, logger: this.logger });
      runtime.onConnect(conn);

      this._bindSocket(socket, conn, broadcaster);
    });

    return this;
  }

  attachTcp(tcpIo) {
    const runtime = this.runtime;
    const broadcaster = (room, event, payload) => {
      if (room) tcpIo.to(room).emit(event, payload);
      else tcpIo.broadcast?.(event, payload) || tcpIo.to?.(runtime.defaultRoom)?.emit?.(event, payload);
    };

    tcpIo.on('connection', (socket) => {
      const conn = new LiveConnection({ transport: 'tcp', socket, logger: this.logger });
      runtime.onConnect(conn);
      this._bindSocket(socket, conn, broadcaster);
    });

    return this;
  }

  _bindSocket(socket, conn, broadcaster) {
    const route = (type, payload) => this._route(conn, tupleLivePacket(type, payload), broadcaster);

    // Backward-compatible named event bindings.
    socket.on('ping', (payload) => route(LIVE_PACKET.PING, payload));
    socket.on('join', (room) => route(LIVE_PACKET.JOIN, room));
    socket.on('leave', (room) => route(LIVE_PACKET.LEAVE, room));
    socket.on('dispatch_signal', (payload) => route(LIVE_PACKET.DISPATCH_SIGNAL, payload));
    socket.on('navigate', (payload) => route(LIVE_PACKET.NAVIGATE, payload));
    socket.on('live_action', (payload) => route(LIVE_PACKET.LIVE_ACTION, payload));

    // New generic envelope binding, supported when the transport emits raw protocol packets.
    socket.on('live:packet', (packet) => this._route(conn, packet, broadcaster));
    socket.on('packet', (packet) => {
      try {
        const normalized = normalizeLivePacket(packet, { transport: conn.transport, maxBytes: this.maxPacketBytes });
        if (String(normalized.type).startsWith('live_') || String(normalized.type).startsWith('dispatch_')) {
          this._route(conn, packet, broadcaster);
        }
      } catch {}
    });

    socket.on?.('close', () => this.runtime.metrics?.inc?.('connections_closed_total', 1, { transport: conn.transport }));
    socket.on?.('disconnect', () => this.runtime.metrics?.inc?.('connections_closed_total', 1, { transport: conn.transport }));
  }

  _route(conn, packetInput, broadcaster) {
    safeCall(this.logger, async () => {
      const packet = normalizeLivePacket(packetInput, { transport: conn.transport, maxBytes: this.maxPacketBytes });
      assertSupportedProtocol(packet);

      switch (packet.type) {
        case LIVE_PACKET.PING:
          return this.runtime.handlePing?.(conn, packet.payload);
        case LIVE_PACKET.JOIN:
          return this.runtime.handleJoin(conn, packet.payload, packet);
        case LIVE_PACKET.LEAVE:
          return this.runtime.handleLeave(conn, packet.payload, packet);
        case LIVE_PACKET.DISPATCH_SIGNAL:
          return this.runtime.handleDispatchSignal(conn, packet.payload, broadcaster, packet);
        case LIVE_PACKET.NAVIGATE:
          return this.runtime.handleNavigate(conn, packet.payload, packet);
        case LIVE_PACKET.LIVE_ACTION:
          return this.runtime.handleLiveAction(conn, packet.payload, broadcaster, packet);
        default:
          conn.send('ack', { id: packet.id, error: `Unknown Live packet type: ${packet.type}` });
      }
    });
  }
}
