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

test.beforeEach(() => {
  FakeWebSocket.reset();
});

test('dynamic incoming event routes expose parameters through one onAny listener', async () => {
  const seen = [];
  const routes = defineClientWsRoutes((Ws) => {
    Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
      Ws.event('room:message/:roomId', (request) => {
        seen.push({
          roomId: request.param('roomId'),
          payload: request.payload,
        });
      }).name('room.message');
    });
  });

  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
  });

  client.useRoutes(routes);
  const ws = openClient(client);
  ws.receive(packet([
    'room:message/general',
    { text: 'hello' },
  ]));

  await tick();

  assert.deepEqual(seen, [{
    roomId: 'general',
    payload: { text: 'hello' },
  }]);

  client.destroy();
});

test('dynamic named command routes build the event from parameters', async () => {
  const manifest = {
    schemaVersion: 1,
    protocol: 'ws',
    fingerprint: 'dynamic',
    routes: [{
      name: 'ws.chat.room.message.send',
      direction: 'client-to-server',
      namespace: '/chat',
      event: 'room:message/:roomId',
      ack: { mode: 'required', timeoutMs: 1_000 },
      maxPayloadBytes: 1024,
      parameters: [{ name: 'roomId', wildcard: false }],
    }],
  };

  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    routeManifest: manifest,
  });

  const ws = openClient(client);
  const pending = client
    .route('ws.chat.room.message.send', {
      roomId: 'general',
    })
    .request({ text: 'hello' });
  const outbound = JSON.parse(ws.sent.at(-1));

  assert.equal(outbound[0], 'room:message/general');
  ws.receive(packet(['__ack__', outbound[2], { accepted: true }]));
  assert.deepEqual(await pending, { accepted: true });

  client.destroy();
});
