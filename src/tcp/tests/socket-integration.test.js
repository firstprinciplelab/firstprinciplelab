'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import RawNodeServer from '../core/Server.js';
import SocketSkin from '../skins/socket/Protocol.js';
import TcpClient from '../client/index.js';

async function setup(options = {}) {
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false, observability: { enabled: true }, ...options });
  const server = new RawNodeServer(skin, { profile: 'enterprise', host: '127.0.0.1', port: 0 });
  await server.listenAsync(0, '127.0.0.1');
  return { skin, server, address: server.address() };
}

test('socket skin and client preserve ACK, callback, event, and room APIs', async () => {
  const { skin, server, address } = await setup();
  skin.handle('echo', async (_socket, data, ack) => { await ack?.({ echoed: data }); });
  skin.handle('room:join', async (socket, room, ack) => { socket.join(room); await ack?.({ joined: room }); });
  const client = new TcpClient('127.0.0.1', address.port, { ackTimeoutMs: 3000 });
  try {
    await client.connectAsync();
    assert.deepEqual(await client.request('echo', { id: 1 }), { echoed: { id: 1 } });
    const callback = new Promise((resolve) => client.send('echo', 'callback', resolve));
    assert.deepEqual(await callback, { echoed: 'callback' });
    assert.deepEqual(await client.request('room:join', 'alpha'), { joined: 'alpha' });
    const announcement = once(client, 'announcement');
    assert.equal(skin.to('alpha').emit('announcement', { ok: true }), 1);
    assert.deepEqual((await announcement)[0], { ok: true });
    assert.equal(server.connections, 1);
    assert.equal(skin.connections, 1);
  } finally { await client.close(); await server.close({ graceful: true }); }
});

test('typed compression supports small plain and large compressed frames after negotiation', async () => {
  const { skin, server, address } = await setup({ compression: { enabled: true, advertise: true, thresholdBytes: 128, algorithm: 'deflate' } });
  skin.handle('echo', async (_socket, data, ack) => { await ack?.(data); });
  const client = new TcpClient('127.0.0.1', address.port, { compression: { enabled: true, thresholdBytes: 128, algorithm: 'deflate' }, ackTimeoutMs: 5000 });
  const negotiated = once(client, 'negotiated');
  try {
    await client.connectAsync();
    const [state] = await negotiated;
    assert.equal(state.mode, 'typed');
    assert.equal(await client.request('echo', 'small'), 'small');
    const large = 'x'.repeat(4096);
    assert.equal(await client.request('echo', large), large);
    assert.equal(client.connected, true);
    assert.ok(client.snapshot().compressionOutBytes > 0);
  } finally { await client.close(); await server.close({ graceful: true }); }
});

test('server lifecycle is idempotent and exposes health and pressure', async () => {
  const { server } = await setup();
  try {
    assert.equal(server.health().ok, true);
    assert.equal(server.pressure().connections, 0);
    const first = server.close({ graceful: true });
    const second = server.close({ graceful: true });
    assert.equal(first, second);
    await first;
    assert.equal(server.state, 'closed');
  } finally {
    await server.close({ graceful: true });
  }
});
