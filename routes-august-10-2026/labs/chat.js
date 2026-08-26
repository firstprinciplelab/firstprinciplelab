'use strict';

import RealtimeSmokePageController
  from '#controllers/RealtimeSmokePageController.js';

/**
 * Register the zero-database WebSocket routing smoke-test page.
 *
 * routes/web.js already imports and invokes this registrar, so no second HTTP
 * route loader or server is introduced.
 */
export default function registerChatRoutes(Router) {
  Router
    .get(
      '/chat',
      [RealtimeSmokePageController, 'index'],
    )
    .name('realtime.smoke.chat');

  Router
    .get(
      '/realtime-smoke',
      [RealtimeSmokePageController, 'index'],
    )
    .name('realtime.smoke.index');

  return Router;
}
