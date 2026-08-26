'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import HybridServer from '../core/HybridServer.js';
import SocketSkin from '../skins/socket/Protocol.js';
import TcpClient from '../client/index.js';

function rawHttp(port, parts) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const chunks = [];
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => resolve(Buffer.concat(chunks).toString()));
    socket.on('error', reject);
    socket.on('connect', async () => {
      for (const [part, wait] of parts) {
        socket.write(part);
        if (wait) await new Promise((done) => setTimeout(done, wait));
      }
    });
  });
}

test('HybridServer routes split HTTP prefixes and RawNode TCP on one port', async () => {
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false });
  skin.handle('echo', async (_socket, data, ack) => { await ack?.(data); });
  const httpApp = (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain', connection: 'close' }); res.end('http-ok'); };
  const server = new HybridServer(skin, httpApp, null, { profile: 'enterprise', host: '127.0.0.1', port: 0, maxSniffBytes: 16, disambiguationTimeoutMs: 500 });
  await server.listenAsync(0, '127.0.0.1');
  const client = new TcpClient('127.0.0.1', server.address().port, { ackTimeoutMs: 3000 });
  try {
    const response = await rawHttp(server.address().port, [['G', 5], ['ET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n', 0]]);
    assert.match(response, /200 OK/);
    assert.match(response, /http-ok/);
    await client.connectAsync();
    const large = 'x'.repeat(4096);
    assert.equal(await client.request('echo', large), large);
    assert.ok(server.connections >= 1);
  } finally { await client.close(); await server.close({ graceful: true }); }
});

test('HybridServer does not truncate a first TCP chunk larger than the sniff limit', async () => {
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false });
  skin.handle('first:chunk', async (_socket, data, ack) => { await ack?.(data.length); });
  const server = new HybridServer(skin, (_req, res) => res.end('ok'), null, { profile: 'enterprise', host: '127.0.0.1', port: 0, maxSniffBytes: 16, disambiguationTimeoutMs: 500 });
  await server.listenAsync(0, '127.0.0.1');
  const client = new TcpClient('127.0.0.1', server.address().port, { ackTimeoutMs: 3000 });
  try {
    await client.connectAsync();
    assert.equal(await client.request('first:chunk', 'y'.repeat(32 * 1024)), 32 * 1024);
  } finally { await client.close(); await server.close({ graceful: true }); }
});
