'use strict';

export default class RealtimeSmokeController {
  constructor(app = null) {
    this.app = app;
  }

  async connected(request) {
    this.app?.ui?.setTransport?.(
      'open',
      request.socketId ||
      request.socket?.id ||
      null,
    );

    this.app?.ui?.pass?.(
      'transport',
      'WebSocket transport opened.',
    );

    await this.app?.diagnosticsPromise;

    await this.app?.runEcho?.(
      'automatic',
    );
  }

  serverMessage(request) {
    this.app?.ui?.showPayload?.(
      'serverPush',
      request.payload,
    );

    this.app?.ui?.pass?.(
      'serverPush',
      'Backend push arrived through frontend routing.',
    );

    this.app?.ui?.log?.(
      'backend → browser',
      request.payload,
    );
  }

  reply(request) {
    this.app?.ui?.showPayload?.(
      'serverReply',
      request.payload,
    );

    this.app?.ui?.pass?.(
      'serverReply',
      'Backend reply event arrived through frontend routing.',
    );

    this.app?.ui?.log?.(
      'backend → browser reply',
      request.payload,
    );
  }

  serverError(request) {
    this.app?.ui?.fail?.(
      'serverReply',
      request.payload?.message ||
      'The backend emitted smoke:error.',
    );

    this.app?.ui?.log?.(
      'backend smoke:error',
      request.payload,
    );
  }

  disconnected(request) {
    this.app?.ui?.setTransport?.(
      'closed',
      null,
    );

    this.app?.ui?.warn?.(
      'transport',
      `Disconnected: ${format(request.payload)}`,
    );
  }

  error(request) {
    this.app?.ui?.fail?.(
      'transport',
      request.payload?.message ||
      'WebSocket client route error.',
    );

    this.app?.ui?.log?.(
      'client route error',
      request.payload,
    );
  }
}

function format(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value ?? 'unknown');
  }
}
