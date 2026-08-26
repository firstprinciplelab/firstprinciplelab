'use strict';

// routes/ws.js
// Minimal backend WebSocket-routing smoke test. No database or Chat provider.

import Ws from '#routes-ws';
import RealtimeSmokeController from '#ws-controllers/RealtimeSmokeController.js';

Ws.namespace('/chat', {name: 'ws.smoke.'}, () => {
  /*
   * Immediately pushes smoke:server to the connecting browser. This proves
   * backend route -> controller -> browser delivery without a browser command.
   */
  Ws.connection([RealtimeSmokeController, 'connected']).name('connected').timeout(5_000);

  /*
   * The browser calls the named frontend route ws.smoke.echo. RawNode maps it
   * to smoke:echo, invokes this controller action, and requires an ACK.
   */
  Ws.command('smoke:echo',[RealtimeSmokeController, 'echo']).name('echo')
    .ack({
      mode: 'required',
      timeoutMs: 5_000,
    })
    .maxPayload('8kb')
    .timeout(5_000);

  /* Browser-safe declarations for server-to-browser events. */
  Ws.outbound('smoke:server')
    .name('server')
    .maxPayload('8kb');

  Ws.outbound('smoke:reply')
    .name('reply')
    .maxPayload('8kb');

  Ws.disconnect([RealtimeSmokeController, 'disconnected']).name('disconnected').timeout(3_000);
});

/*
 * Deliberately no default facade export. This file is a side-effect route
 * module and is complete after the declarations above execute.
 */
