'use strict';

// routes/ws.js
// Minimal RawNode WsRouter communication proof.
//
// This file intentionally has no database, rooms, middleware, controller,
// frontend route manifest, or application service dependencies.

import Ws from '#routes-ws';

function namespaceName(request) {
  return String(
    request?.socket?.nsp?.name ||
    request?.namespace?.name ||
    request?.namespace ||
    '/chat',
  );
}

function nowIso() {
  return new Date().toISOString();
}

Ws.namespace('/chat', {name: 'ws.smoke.'}, () => {
  /*
   * Proves: WsRouter connection route -> browser event.
   *
   * The browser waits for this event before sending smoke:echo, which removes
   * any possibility of issuing the command before per-socket route handlers
   * have been installed.
   */
  Ws.connection(async (request) => {
    request.socket?.emit?.('smoke:server', {
      ok: true,
      event: 'smoke:server',
      direction: 'server-to-browser',
      message: 'Hello from RawNode WsRouter.',
      socketId: request.socket?.id ?? null,
      namespace: namespaceName(request),
      serverAt: nowIso(),
    });
  })
    .name('connected')
    .timeout(5_000);

  /*
   * Proves: browser packet -> WsRouter command -> reply event + required ACK.
   */
  Ws.command('smoke:echo', async (request, response) => {
    const received =
      request.payload &&
      typeof request.payload === 'object'
        ? request.payload
        : {
          value: request.payload,
        };

    const reply = {
      ok: true,
      event: 'smoke:reply',
      direction: 'server-to-browser',
      message: 'WsRouter received the browser payload.',
      received,
      socketId: request.socket?.id ?? null,
      namespace: namespaceName(request),
      serverAt: nowIso(),
    };

    request.socket?.emit?.(
      'smoke:reply',
      reply,
    );

    response.ack({
      ok: true,
      acknowledged: true,
      route: 'ws.smoke.echo',
      received,
      socketId: reply.socketId,
      namespace: reply.namespace,
      serverAt: reply.serverAt,
    });
  })
    .name('echo')
    .ack({
      mode: 'required',
      timeoutMs: 5_000,
    })
    .maxPayload('8kb')
    .timeout(5_000);

  /* Browser-visible contracts only; they do not install inbound handlers. */
  Ws.outbound('smoke:server')
    .name('server')
    .maxPayload('8kb');

  Ws.outbound('smoke:reply')
    .name('reply')
    .maxPayload('8kb');

  Ws.disconnect(() => undefined)
    .name('disconnected');
});