'use strict';

import { defineClientWsRoutes } from '#ws-client-routing';
import ChatController from '../Websocket/Controllers/ChatController.js';

export default defineClientWsRoutes((Ws) => {
  Ws.namespace('/chat', {
    name: 'ws.chat.',
  }, () => {
    Ws.connection([ChatController, 'connected'])
      .name('connected');

    Ws.event('chat:ready', [ChatController, 'ready'])
      .name('ready');

    Ws.event('message:new', [ChatController, 'message'])
      .name('message.new');

    Ws.event('rawnode:error', [ChatController, 'routeError'])
      .name('route.error');

    Ws.disconnect([ChatController, 'disconnected'])
      .name('disconnected');
  });
});
