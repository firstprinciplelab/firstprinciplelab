'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import SecureRawNodeServer from '../core/SecureServer.js';
import { TlsSessionCache } from '../core/TlsSessionCache.js';
import SocketSkin from '../skins/socket/Protocol.js';
import SecureTcpClient from '../client/SecureTcpClient.js';

const key = await readFile(new URL('./fixtures/key.pem', import.meta.url));
const cert = await readFile(new URL('./fixtures/cert.pem', import.meta.url));

test('SecureRawNodeServer initializes TLS state before creating the server', async () => {
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false });
  skin.handle('echo', async (_socket, data, ack) => { await ack?.(data); });
  const server = new SecureRawNodeServer(skin, { key, cert }, { profile: 'enterprise', host: '127.0.0.1', port: 0, alpnProtocols: ['rawnode-tcp'], sessionResumption: { cache: { maxEntries: 8, maxBytes: 64 * 1024 } } });
  await server.listenAsync(0, '127.0.0.1');
  const client = new SecureTcpClient('127.0.0.1', server.address().port, { tls: { rejectUnauthorized: false, ALPNProtocols: ['rawnode-tcp'] } });
  try {
    await client.connectAsync();
    assert.equal(client.socket.encrypted, true);
    assert.equal(client.socket.alpnProtocol, 'rawnode-tcp');
    assert.equal(await client.request('echo', 'secure'), 'secure');
    assert.ok(server.getCertificateInfo()?.fingerprint256);
    server.updateSecureContext({ key, cert });
    assert.ok(server.pressure().tls.sessionCache);
  } finally { await client.close(); await server.close({ graceful: true }); }
});

test('TLS session cache is bounded by entries, bytes, and expiry', async () => {
  const cache = new TlsSessionCache({ maxEntries: 2, maxBytes: 8, ttlMs: 10, cleanupIntervalMs: 0 });
  cache.set(Buffer.from('a'), Buffer.from('1111'));
  cache.set(Buffer.from('b'), Buffer.from('2222'));
  cache.set(Buffer.from('c'), Buffer.from('3333'));
  assert.ok(cache.snapshot().entries <= 2);
  assert.ok(cache.snapshot().bytes <= 8);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(cache.get(Buffer.from('c')), null);
  cache.close();
});
