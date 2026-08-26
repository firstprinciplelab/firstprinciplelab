'use strict';

export default class ConnectionController {
  constructor(app) {
    this.app = app;
  }

  connected() {
    this.app.service.handleTransportOpen();
  }

  async ready(request) {
    await this.app.service.handleReady(request.payload || {});
  }

  routeError(request) {
    const error = request.payload?.error || request.payload || {};
    this.app.store.pushError(error);
    this.app.store.patchDiagnostics({
      lastErrorCode: error.code || 'CHAT_ROUTE_ERROR',
      lastError: error.message || 'A WebSocket route failed.',
    });
    this.app.notifications.show(
      error.message || 'A WebSocket route failed.',
      { level: 'error' },
    );
  }

  chatError(request) {
    this.routeError(request);
  }

  transportError(request) {
    this.app.service.handleTransportError(request.payload);
  }

  disconnected(request) {
    this.app.service.handleDisconnected(request.payload || null);
  }
}
