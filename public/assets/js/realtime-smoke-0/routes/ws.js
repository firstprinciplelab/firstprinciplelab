'use strict';

import {
  defineClientWsRoutes,
} from '#ws-client-routing';

import RealtimeSmokeController
  from '../controllers/RealtimeSmokeController.js';

/**
 * Browser-side WebSocket event routes.
 *
 * This is intentionally local and self-contained: it does not require a
 * generated server manifest to prove frontend routing works.
 */
export default defineClientWsRoutes(
  (Ws) => {
    Ws.namespace('/chat', {
      name: 'ws.smoke.',
    }, () => {
      Ws.connection(
        [RealtimeSmokeController, 'connected'],
      )
        .name('connected');

      Ws.event(
        'smoke:server',
        [RealtimeSmokeController, 'serverMessage'],
      )
        .name('server')
        .maxPayload('8kb');

      Ws.event(
        'smoke:reply',
        [RealtimeSmokeController, 'reply'],
      )
        .name('reply')
        .maxPayload('8kb');

      /*
       * Named browser-to-server route. The application calls:
       * socket.route('ws.smoke.echo').request(payload)
       */
      Ws.command('smoke:echo', {
        name: 'echo',
        ack: {
          mode: 'required',
          timeoutMs: 5_000,
        },
        maxPayloadBytes: 8 * 1024,
        timeoutMs: 5_000,
      });

      Ws.disconnect(
        [RealtimeSmokeController, 'disconnected'],
      )
        .name('disconnected');

      Ws.error(
        [RealtimeSmokeController, 'error'],
      )
        .name('error');
    });
  },
  {
    name: 'rawnode-realtime-smoke',
  },
);
