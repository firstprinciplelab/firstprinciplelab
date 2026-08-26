'use strict';

import ChatPageController from '#controllers/ChatPageController.js';

export default function registerChatRoutes(Router) {
  Router.get('/chat', [ChatPageController, 'index'])
    .name('chat.index');

  Router.get('/chat/protocol', [ChatPageController, 'protocol'])
    .name('chat.protocol');

  return Router;
}
