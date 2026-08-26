'use strict';

import { Router } from '#Router';
import ChatPageController from '#controllers/ChatPageController.js';
import ChatShowcaseController from '#controllers/ChatShowcaseController.js';

Router.get('/chat', [ChatPageController, 'index']).middleware('session').name('chat.index');
Router.get('/chat/protocol', [ChatPageController, 'protocol']).middleware('session').name('chat.protocol');
Router.get('/chat/health', [ChatPageController, 'health']).name('chat.health');
Router.get('/chat/metrics', [ChatPageController, 'metrics']).name('chat.metrics');
Router.get('/chat/showcase', [ChatShowcaseController, 'index']).middleware('session').name('chat.showcase');
Router.get('/chat/showcase/data', [ChatShowcaseController, 'data']).middleware('session').name('chat.showcase.data');

export default Router;
