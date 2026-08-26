'use strict';

// app/Http/Controllers/WebSocketDemoController.js

// import Controller from './Controller.js';

const DEFAULT_TITLE = 'RawNode WebSocket Chat Demo';
const DEFAULT_WS_PATH = '/realtime';
const DEFAULT_NAMESPACE = '/chat';
const DEFAULT_ROOM = 'general';

function isProduction() {
  return String(
    process.env.APP_ENV ||
    process.env.NODE_ENV ||
    '',
  ).toLowerCase() === 'production';
}

function resolveUserId(request) {
  const value =
    request.user?.id ??
    request.user?._id ??
    request.session?.user_id ??
    'browser-user-1';

  return String(value);
}

function resolveDemoToken() {
  const configured = String(
    process.env.WS_DEMO_TOKEN || '',
  ).trim();

  if (configured) {
    return configured;
  }

  /*
   * This fallback exists strictly for local development.
   */
  if (!isProduction()) {
    return 'dev-token';
  }

  throw Object.assign(
    new Error(
      'WS_DEMO_TOKEN is required to render the WebSocket demo in production.',
    ),
    {
      code: 'WS_DEMO_TOKEN_REQUIRED',
      status: 503,
      expose: false,
    },
  );
}

export default class WebSocketDemoController  {
  /**
   * Render the interactive RawNode WebSocket demonstration page.
   */
  async index(request, response) {
    /*
     * This object is the source of every page-specific variable used by:
     *
     *   resources/views/websocket/demo.rnv
     */
    const viewData = {
      title: DEFAULT_TITLE,

      wsDemo: {
        path:
          process.env.WS_PATH ||
          DEFAULT_WS_PATH,

        namespace:
          process.env.WS_DEMO_NAMESPACE ||
          DEFAULT_NAMESPACE,

        room:
          process.env.WS_DEMO_ROOM ||
          DEFAULT_ROOM,

        userId: resolveUserId(request),

        token: resolveDemoToken(),

        clientCommands: [
          'room:join',
          'message:send',
          'server:probe',
        ],

        serverEvents: [
          'chat:ready',
          'message:new',
          'rawnode:error',
        ],
      },
    };

    return response.render(
      'websocket.demo',
      viewData,
    );
  }
}