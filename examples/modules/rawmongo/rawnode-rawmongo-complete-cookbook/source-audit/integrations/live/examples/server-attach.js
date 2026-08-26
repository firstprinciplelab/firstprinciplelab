// src/rawnode-live/examples/server-attach.js
'use strict';

import { LiveRuntime } from '../src/server/LiveRuntime.js';
import { LiveProtocolRouter } from '../src/server/LiveProtocolRouter.js';

import Counter from './components/Counter.js';

export async function attachLive(app) {
  const ws = app.resolve('ws');   // SocketIOSkin
  const tcp = app.resolve('tcp'); // SocketSkin

  const live = new LiveRuntime(app, {
    spaTarget: '#app',
    defaultRoom: 'general',

    // Minimal SPA navigate handler (you can swap to your HTTP Kernel later)
    onNavigate: async ({ url }) => {
      const view = app.resolve('view');
      const html = await view.render('pages.spa', { url });
      return { target: '#app', html, title: `Page: ${url}` };
    }
  });

  // Register components
  live.register('counter', Counter);

  // Attach protocol routes
  const router = new LiveProtocolRouter(live);
  router.attachWs(ws);   // matches live.js arrays
  router.attachTcp(tcp); // same handler surface

  return live;
}
