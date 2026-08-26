'use strict';

// app/Websocket/RealtimeSmokeController.js

import Controller from './Controller.js';

export default class RealtimeSmokeController
  extends Controller {
  async connected(request) {
    const payload = {
      ok: true,
      direction: 'backend-to-browser',
      event: 'smoke:server',
      routeGraph: 'ws.smoke.v2',
      message:
        'Hello from RawNode backend WebSocket routing.',
      socketId:
        request.socket?.id ||
        null,
      namespace:
        namespaceName(request),
      serverAt:
        new Date().toISOString(),
    };

    log(
      this.logger,
      'info',
      '[RealtimeSmoke] connection route executed.',
      {
        socketId: payload.socketId,
        namespace: payload.namespace,
      },
    );

    request.socket?.emit?.(
      'smoke:server',
      payload,
    );

    return payload;
  }

  async echo(request) {
    const browserPayload =
      request.payload &&
      typeof request.payload === 'object'
        ? request.payload
        : {
          value: request.payload,
        };

    const reply = {
      ok: true,
      direction: 'backend-to-browser',
      event: 'smoke:reply',
      routeGraph: 'ws.smoke.v2',
      message:
        'RawNode backend received the browser command.',
      received:
        browserPayload,
      socketId:
        request.socket?.id ||
        null,
      namespace:
        namespaceName(request),
      serverAt:
        new Date().toISOString(),
    };

    log(
      this.logger,
      'info',
      '[RealtimeSmoke] smoke:echo route executed.',
      {
        socketId: reply.socketId,
        namespace: reply.namespace,
        sequence:
          browserPayload?.sequence ||
          null,
      },
    );

    request.socket?.emit?.(
      'smoke:reply',
      reply,
    );

    return {
      ok: true,
      acknowledged: true,
      route: 'ws.smoke.echo',
      routeGraph: 'ws.smoke.v2',
      received: browserPayload,
      socketId: reply.socketId,
      namespace: reply.namespace,
      serverAt: reply.serverAt,
    };
  }

  async socketError(request) {
    const error = request.payload;

    log(
      this.logger,
      'error',
      '[RealtimeSmoke] socket error route executed.',
      {
        socketId:
          request.socket?.id ||
          null,
        code:
          error?.code ||
          null,
        message:
          error?.message ||
          String(error || 'socket error'),
      },
    );

    request.socket?.emit?.(
      'smoke:error',
      {
        ok: false,
        code:
          error?.code ||
          'SMOKE_SOCKET_ERROR',
        message:
          error?.message ||
          'WebSocket socket error.',
        serverAt:
          new Date().toISOString(),
      },
    );
  }

  async disconnected(request) {
    log(
      this.logger,
      'info',
      '[RealtimeSmoke] browser disconnected.',
      {
        socketId:
          request.socket?.id ||
          null,
        namespace:
          namespaceName(request),
      },
    );
  }
}

function namespaceName(request) {
  const value = request?.namespace;
  if (typeof value === 'string') return value;
  return value?.name ||
    request?.socket?.nsp?.name ||
    request?.socket?.namespace ||
    null;
}

function log(logger, level, message, details) {
  const method = logger?.[level] ||
    console[level] ||
    console.log;

  try {
    method.call(
      logger || console,
      message,
      details,
    );
  } catch {}
}
