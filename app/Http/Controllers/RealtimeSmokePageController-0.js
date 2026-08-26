'use strict';

export default class RealtimeSmokePageController {
  async index(request, response) {
    const production =
      String(
        process.env.APP_ENV ||
        process.env.NODE_ENV ||
        '',
      ).toLowerCase() === 'production';

    return await response.render(
      'realtime.smoke',
      {
        title:
          'RawNode WebSocket Routing Smoke Test',

        smoke: {
          path:
            process.env.WS_PATH ||
            '/realtime',

          namespace:
            '/chat',

          route:
            'ws.smoke.echo',

          /*
           * Compatibility with an optional local token-only handshake
           * provider used earlier in this application. Never expose a shared
           * development token in production.
           */
          token:
            production
              ? null
              : (
                process.env.WS_DEMO_TOKEN ||
                'dev-token'
              ),

          assetVersion:
            process.env.REALTIME_SMOKE_ASSET_VERSION ||
            '1',
        },
      },
    );
  }
}
