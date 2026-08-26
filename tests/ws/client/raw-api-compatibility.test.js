'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawSocketClient,
  RAW_SOCKET_CLIENT_VERSION,
} from '../../../src/ws/client/RawSocketClient.js';
import {
  FakeWebSocket,
  openClient,
  packet,
  parseSent,
} from './helpers.js';

test.beforeEach(() => {
  FakeWebSocket.reset();
});

test('existing on/emit/emitWithAck behavior remains available', async () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    WebSocket: FakeWebSocket,
    browserEvents: false,
  });

  const received = [];
  client.on('message:new', (payload) => received.push(payload));

  const ws = openClient(client);

  assert.equal(client.connected, true);
  assert.equal(client.emit('message:send', { text: 'hello' }), true);
  assert.deepEqual(parseSent(ws), ['message:send', { text: 'hello' }]);

  ws.receive(packet(['message:new', { text: 'world' }]));
  assert.deepEqual(received, [{ text: 'world' }]);

  const pending = client.emitWithAck('room:join', { room: 'general' });
  const outbound = parseSent(ws);
  const ackId = outbound[2];

  ws.receive(packet(['__ack__', ackId, { joined: 'general' }]));

  assert.deepEqual(await pending, { joined: 'general' });
  assert.equal(RAW_SOCKET_CLIENT_VERSION, '2.1.0');

  client.destroy();
});

test('routing is not created for clients that never opt in', () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    WebSocket: FakeWebSocket,
    browserEvents: false,
  });

  assert.equal(client.routeSnapshot(), null);
  assert.equal(client.routeHealth().mounted, false);
  assert.equal(client.snapshot().routes, null);

  client.destroy();
});
