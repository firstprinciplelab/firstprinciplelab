'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http2 from 'node:http2';
import { HttpClient } from '../../index.js';

test('optional HTTP/2 transport pools sessions and streams request bodies', async () => {
  const server = http2.createServer();
  let streams = 0;
  server.on('stream', async (stream, headers) => {
    streams++;
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    stream.respond({ ':status': 200, 'content-type': 'application/json' });
    stream.end(JSON.stringify({
      method: headers[':method'],
      path: headers[':path'],
      body: Buffer.concat(chunks).toString('utf8'),
    }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const client = new HttpClient({
    profile: 'compat',
    transport: { http2: { enabled: true } },
    security: { allowPrivateNetworks: true, allowLoopback: true },
  });
  try {
    const first = await client.post(`http://127.0.0.1:${port}/h2`, { hello: 'world' }, { httpVersion: 2 });
    const second = await client.get(`http://127.0.0.1:${port}/again`, { httpVersion: 2 });
    assert.equal(first.httpVersion, '2.0');
    assert.equal(first.data.method, 'POST');
    assert.deepEqual(JSON.parse(first.data.body), { hello: 'world' });
    assert.equal(second.data.path, '/again');
    assert.equal(streams, 2);
    assert.equal(client.transports.diagnostics().http2.sessions, 1);
  } finally {
    await client.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
