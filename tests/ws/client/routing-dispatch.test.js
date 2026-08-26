'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { RawSocketClient } from '../../../src/ws/client/RawSocketClient.js';
import { defineClientWsRoutes } from '../../../src/ws/client/routing/index.js';
import {
  FakeWebSocket,
  openClient,
  packet,
  tick,
} from './helpers.js';

class ChatController {
  async ready(request, response) {
    request.context.calls.push([
      'controller',
      request.payload,
      typeof response.route,
    ]);
    return { clientReady: true };
  }
}

test.beforeEach(() => {
  FakeWebSocket.reset();
});

test('exact routed events execute middleware and controllers alongside raw listeners', async () => {
  const calls = [];
  const raw = [];
  const routes = defineClientWsRoutes((Ws) => {
    Ws.use(async (request, _response, next) => {
      request.context.calls = calls;
      calls.push(['middleware:before']);
      const result = await next();
      calls.push(['middleware:after']);
      return result;
    });

    Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
      Ws.event('chat:ready', [ChatController, 'ready'])
        .name('ready')
        .ack('optional');
    });
  });

  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
  });

  client.on('chat:ready', (payload) => raw.push(payload));
  client.useRoutes(routes);

  const ws = openClient(client);
  ws.receive(packet(['chat:ready', { socketId: 'abc' }, 7]));

  await tick();

  assert.deepEqual(raw, [{ socketId: 'abc' }]);
  assert.deepEqual(calls, [
    ['middleware:before'],
    ['controller', { socketId: 'abc' }, 'function'],
    ['middleware:after'],
  ]);
  assert.deepEqual(JSON.parse(ws.sent.at(-1)), [
    '__ack__',
    7,
    { clientReady: true },
  ]);
  assert.equal(client.routeHealth().attached, true);

  client.destroy();
});
