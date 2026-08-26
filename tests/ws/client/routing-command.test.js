'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { RawSocketClient } from '../../../src/ws/client/RawSocketClient.js';
import {
  ClientWsNamespaceMismatchError,
  ClientWsPayloadTooLargeError,
} from '../../../src/ws/client/routing/index.js';
import {
  FakeWebSocket,
  openClient,
  packet,
  parseSent,
} from './helpers.js';

const manifest = Object.freeze({
  schemaVersion: 1,
  protocol: 'ws',
  fingerprint: 'manifest-a',
  routes: [
    {
      name: 'ws.chat.message.send',
      direction: 'client-to-server',
      namespace: '/chat',
      event: 'message:send',
      ack: { mode: 'required', timeoutMs: 1_000 },
      maxPayloadBytes: 256,
      parameters: [],
    },
    {
      name: 'ws.chat.message.new',
      direction: 'server-to-client',
      namespace: '/chat',
      event: 'message:new',
      ack: { mode: 'none', timeoutMs: 1_000 },
      maxPayloadBytes: 256,
      parameters: [],
    },
  ],
});

test.beforeEach(() => {
  FakeWebSocket.reset();
});

test('named commands use manifest ACK and payload contracts', async () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    routeManifest: manifest,
  });

  const ws = openClient(client);
  const pending = client
    .route('ws.chat.message.send')
    .request({ text: 'hello' });
  const outbound = parseSent(ws);

  assert.equal(outbound[0], 'message:send');
  assert.deepEqual(outbound[1], { text: 'hello' });
  assert.equal(typeof outbound[2], 'number');

  ws.receive(packet([
    '__ack__',
    outbound[2],
    { accepted: true },
  ]));

  assert.deepEqual(await pending, { accepted: true });
  client.destroy();
});

test('named commands reject oversized payloads before queueing or sending', async () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    routeManifest: manifest,
  });

  await assert.rejects(
    client
      .route('ws.chat.message.send')
      .request({ text: 'x'.repeat(1_000) }),
    ClientWsPayloadTooLargeError,
  );

  assert.equal(client.queueSize, 0);
  client.destroy();
});

test('named routes enforce namespace identity', () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/other',
    WebSocket: FakeWebSocket,
    browserEvents: false,
    routeManifest: manifest,
  });

  assert.throws(
    () => client.route('ws.chat.message.send').emit({ text: 'no' }),
    ClientWsNamespaceMismatchError,
  );

  client.destroy();
});

test('locally declared commands inherit authoritative server manifest contracts', async () => {
  const client = new RawSocketClient('/realtime', {
    autoConnect: false,
    namespace: '/chat',
    WebSocket: FakeWebSocket,
    browserEvents: false,
  });

  client.useRoutes((Ws) => {
    Ws.namespace('/chat', { name: 'ws.chat.' }, () => {
      Ws.command('message:send')
        .name('message.send');
    });
  }, { manifest });

  const operator = client.route('ws.chat.message.send');
  assert.equal(operator.snapshot().ack.mode, 'required');
  assert.equal(operator.snapshot().maxPayloadBytes, 256);

  const ws = openClient(client);
  const pending = operator.request({ text: 'contract' });
  const outbound = parseSent(ws);
  ws.receive(packet(['__ack__', outbound[2], { accepted: true }]));
  assert.deepEqual(await pending, { accepted: true });

  client.destroy();
});
