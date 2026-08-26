"use strict";

// routes/chat.js

import { Router } from "#Router";

import ChatPageController from '#controllers/ChatPageController.js';


  Router.get('/chat', [ChatPageController, 'index'])
    .middleware("session")
    .name('chat.index');

  Router.get('/chat/protocol', [ChatPageController, 'protocol'])
    .middleware("session")
    .name('chat.protocol');

export default Router;

