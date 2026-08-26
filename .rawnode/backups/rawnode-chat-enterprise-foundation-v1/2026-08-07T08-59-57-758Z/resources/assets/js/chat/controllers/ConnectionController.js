'use strict';

export default class ConnectionController {
  constructor(app) {
    this.app = app;
  }



  connected() {
  /*
   * This callback represents the RawSocketClient transport becoming open.
   *
   * The current Chat UI uses `online` as its transport-ready state. Protocol
   * and room readiness are tracked separately in diagnostics and are completed
   * by chat:ready and room:join.
   */
  this.app.store.setConnection(
    'online',
    {
      transportState:
        'open',

      protocolReady:
        false,

      roomReady:
        false,

      socketId:
        this.app.service.socket?.id ||
        null,
    },
  );
}

  async ready(request) {
    await this.app.service.handleReady(request.payload || {});
  }

  routeError(request) {
    const error = request.payload?.error || request.payload || {};
    this.app.store.pushError(error);
    this.app.notifications.show(error.message || 'A WebSocket route failed.', { level: 'error' });
  }

  chatError(request) {
    this.routeError(request);
  }

  transportError(request) {
    const error = request.payload instanceof Error
      ? request.payload
      : Object.assign(new Error(request.payload?.message || 'WebSocket connection failed.'), request.payload || {});
    this.app.store.setConnection('failed');
    this.app.store.pushError(error);
    this.app.notifications.show(error.message, { level: 'error' });
  }

  disconnected(request) {
    const reconnecting = this.app.service.socket?.active === true;
    this.app.store.setConnection(reconnecting ? 'reconnecting' : 'offline');
    this.app.store.patchDiagnostics({ socketId: null, disconnect: request.payload || null });
  }
}
