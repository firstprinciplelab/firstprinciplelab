// src/live/src/server/LiveHub.js
'use strict';

import { LiveRuntime } from './LiveRuntime.js';
import { LiveProtocolRouter } from './LiveProtocolRouter.js';

/**
 * @deprecated LiveHub is retained only as a compatibility adapter.
 * Use LiveRuntime + LiveProtocolRouter for all new code.
 */
export class LiveHub extends LiveRuntime {
  constructor(app, { registry, spa, secret, logger } = {}) {
    super(app, {
      registry,
      secret,
      logger,
      onNavigate: spa && typeof spa.render === 'function'
        ? async ({ url, cookie }) => {
            const page = await spa.render(url, { cookie: cookie || '' });
            return { target: '#app', html: page.html, title: page.title || '' };
          }
        : null,
    });
    this.spa = spa || null;
    this.router = new LiveProtocolRouter(this, { logger: this.logger });
  }

  join(socket, room) {
    return this.handleJoin(this._conn(socket), room);
  }

  leave(socket, room) {
    return this.handleLeave(this._conn(socket), room);
  }

  disconnect() {}

  dispatchSignal(socket, msg) {
    const conn = this._conn(socket);
    const broadcaster = (room, event, payload) => {
      try { socket?.to?.(room)?.emit?.(event, payload); } catch {}
      try { socket?.emit?.(event, payload); } catch {}
    };
    return this.handleDispatchSignal(conn, msg, broadcaster);
  }

  navigate(socket, msg) {
    return this.handleNavigate(this._conn(socket), msg);
  }

  liveAction(socket, payload) {
    return this.handleLiveAction(this._conn(socket), payload);
  }

  _conn(socket) {
    return {
      transport: 'legacy',
      socket,
      id: () => socket?.id || null,
      join: (room) => socket?.join?.(room),
      leave: (room) => socket?.leave?.(room),
      send: (event, data) => socket?.emit?.(event, data),
    };
  }
}
