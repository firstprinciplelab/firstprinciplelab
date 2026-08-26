'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import TcpClient from '../client/index.js';
import RawNodeServer from '../core/Server.js';
import SocketSkin from '../skins/socket/Protocol.js';

test('plain TcpClient preserves eager socket, writer, and parser compatibility fields', async () => {
  const client = new TcpClient('127.0.0.1', 1, { reconnect: false });
  try {
    assert.ok(client.socket);
    assert.ok(client.writer);
    assert.ok(client.parser);
    assert.equal(client.parser, client._parser);
  } finally {
    await client.close({ drain: false, timeoutMs: 50 });
  }
});

test('aborted offline client writes release queue bytes and items immediately', async () => {
  const client = new TcpClient('127.0.0.1', 1, { reconnect: false, maxOfflineQueueBytes: 1024, maxOfflineQueueItems: 4 });
  const controller = new AbortController();
  const pending = client.notify('offline:event', { value: 'queued' }, { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(client.pressure().offline.items, 1);
  controller.abort(new Error('offline cancelled'));
  await assert.rejects(pending, /offline cancelled/);
  assert.deepEqual(client.pressure().offline, { items: 0, bytes: 0, maxItems: 4, maxBytes: 1024 });
  await client.close({ drain: false, timeoutMs: 50 });
});

test('failed request admission releases its acknowledgement ticket', async () => {
  const client = new TcpClient('127.0.0.1', 1, { reconnect: false, offlineQueue: false });
  await assert.rejects(client.request('not:connected', { ok: true }, { offline: false }), (error) => error.code === 'TCP_CLIENT_NOT_CONNECTED');
  assert.equal(client.acks.size, 0);
  await client.close({ drain: false, timeoutMs: 50 });
});

test('explicit reopen creates fresh transport and acknowledgement ownership', async () => {
  const skin = new SocketSkin({ clusterBroadcast: false });
  skin.handle('echo', async (_socket, value, ack) => ack?.(value));
  const server = new RawNodeServer(skin, { host: '127.0.0.1', port: 0 });
  await server.listenAsync(0, '127.0.0.1');
  const client = new TcpClient('127.0.0.1', server.address().port, { reconnect: false, ackTimeoutMs: 1000 });
  try {
    await client.connectAsync();
    assert.equal(await client.request('echo', 'one'), 'one');
    const firstSocket = client.socket;
    await client.close();
    await client.connectAsync({ reopen: true });
    assert.notEqual(client.socket, firstSocket);
    assert.equal(await client.request('echo', 'two'), 'two');
  } finally {
    await client.close().catch(() => {});
    await server.close();
  }
});
