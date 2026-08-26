'use strict';

import {
  defineClientWsRoutes,
} from '#ws-client-routing';

import RealtimeSmokeController
  from '../controllers/RealtimeSmokeController.js';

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

      Ws.event(
        'smoke:error',
        [RealtimeSmokeController, 'serverError'],
      )
        .name('error')
        .maxPayload('8kb');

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
        .name('client.error');
    });
  },
  {
    name: 'rawnode-realtime-smoke-diagnostics-v2',
  },
);
