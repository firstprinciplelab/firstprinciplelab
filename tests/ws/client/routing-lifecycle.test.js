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

test('route listeners survive reconnect without duplication', async () => {
  let connections = 0;
  let messages = 0;
  const routes = defineClientWsRoutes((Ws) => {
    Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
      Ws.connection(() => {
        connections++;
      }).name('connected');

      Ws.event('message:new', () => {
        messages++;
      }).name('message.new');
    });
  });

  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    reconnection: false,
  });

  client.useRoutes(routes);

  let ws = openClient(client);
  ws.receive(packet(['message:new', { id: 1 }]));
  await tick();

  client.disconnect();
  ws = openClient(client);
  ws.receive(packet(['message:new', { id: 2 }]));
  await tick();

  assert.equal(connections, 2);
  assert.equal(messages, 2);

  client.destroy();
});

test('destroy closes and detaches the client router', async () => {
  let messages = 0;
  const routes = defineClientWsRoutes((Ws) => {
    Ws.namespace('/chat', () => {
      Ws.event('message:new', () => {
        messages++;
      }).name('message.new');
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
  client.destroy();

  client.emitLocal('message:new', { id: 1 });
  await tick();

  assert.equal(messages, 0);
  assert.equal(client.routeSnapshot(), null);
  assert.equal(ws.readyState, FakeWebSocket.CLOSED);
});

test('hello route fingerprints are compared without changing the wire protocol', async () => {
  const manifest = {
    schemaVersion: 1,
    protocol: 'ws',
    fingerprint: 'expected',
    routes: [],
  };
  const diagnostics = [];
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    routeManifest: manifest,
  });

  client.on('routes:mismatch', (value) => diagnostics.push(value));
  const ws = openClient(client);
  ws.receive(packet(['__rn:hello', {
    id: 'socket-1',
    routesFingerprint: 'actual',
  }]));

  await tick();

  assert.equal(diagnostics.length, 1);
  assert.deepEqual(diagnostics[0], {
    ok: false,
    checked: true,
    expected: 'expected',
    actual: 'actual',
  });

  client.destroy();
});
