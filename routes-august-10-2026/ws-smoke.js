'use strict';

// routes/ws-smoke.js

import { Router } from '#Router';

Router.get('/ws-smoke', (_request, response) => {
  const production =
    String(
      process.env.APP_ENV ||
      process.env.NODE_ENV ||
      '',
    ).toLowerCase() === 'production';

  return response.render('ws-smoke', {
    title: 'RawNode WsRouter Smoke Test',

    wsSmoke: {
      path:
        process.env.WS_PATH ||
        '/realtime',

      namespace:
        '/chat',

      timeoutMs:
        5_000,

      /*
       * Local compatibility for an older token-only handshake provider.
       * Never render a shared production token into a browser page.
       */
      token:
        production
          ? null
          : (
            process.env.WS_DEMO_TOKEN ||
            'dev-token'
          ),
    },
  });
})
  .name('ws.smoke');


  export default Router;