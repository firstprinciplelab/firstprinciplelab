'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import SecureHybridServer from '../core/SecureHybridServer.js';
import SocketSkin from '../skins/socket/Protocol.js';
import SecureTcpClient from '../client/SecureTcpClient.js';

const key = await readFile(new URL('./fixtures/key.pem', import.meta.url));
const cert = await readFile(new URL('./fixtures/cert.pem', import.meta.url));

function httpsGet(port) {
  return new Promise((resolve, reject) => {
    const request = https.get({ host: '127.0.0.1', port, path: '/', rejectUnauthorized: false, agent: false }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ statusCode: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('error', reject);
  });
}

test('SecureHybridServer serves HTTPS and framed TCP over the same TLS port', async () => {
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false });
  skin.handle('echo', async (_socket, data, ack) => { await ack?.(data); });
  const server = new SecureHybridServer(
    skin,
    (_request, response) => { response.statusCode = 200; response.end('secure-http'); },
    null,
    { key, cert },
    { profile: 'enterprise', host: '127.0.0.1', port: 0, alpnProtocols: ['http/1.1', 'rawnode-tcp'] },
  );
  await server.listenAsync(0, '127.0.0.1');
  const port = server.address().port;
  const client = new SecureTcpClient('127.0.0.1', port, { tls: { rejectUnauthorized: false, ALPNProtocols: ['rawnode-tcp'] } });
  try {
    const httpResult = await httpsGet(port);
    assert.equal(httpResult.statusCode, 200);
    assert.equal(httpResult.body, 'secure-http');

    await client.connectAsync();
    assert.deepEqual(await client.request('echo', { secure: true }), { secure: true });
    assert.ok(server.getCertificateInfo()?.fingerprint256);
    assert.ok(server.pressure().tls.sessionCache);
  } finally {
    await client.close();
    await server.close({ graceful: true });
  }
});
