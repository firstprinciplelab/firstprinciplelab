'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http2 from 'node:http2';
import { once } from 'node:events';
import rawnodeHttp, { createHttp2Server } from '../../src/index.js';

function request(client, headers, body = null) {
  return new Promise((resolve, reject) => {
    const stream = client.request(headers);
    const chunks = [];
    let responseHeaders = null;
    stream.on('response', (value) => { responseHeaders = value; });
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve({ headers: responseHeaders, body: Buffer.concat(chunks).toString('utf8') }));
    stream.on('error', reject);
    if (body) stream.write(body);
    stream.end();
  });
}

test('cleartext HTTP/2 adapter dispatches fluent routes and parsed JSON through the isolated bridge', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.use(rawnodeHttp.json({ limit: '32kb' }));
  app.post('/h2/:id', (req, res) => res.status(201).json({
    id: req.params.id, body: req.body, requestId: !!req.id, transport: req.context?.transport,
  }));
  const server = createHttp2Server(app, { maxBodyBytes: 64 * 1024 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = http2.connect(`http://127.0.0.1:${server.address().port}`);
  try {
    const payload = JSON.stringify({ ok: true });
    const response = await request(client, {
      ':method': 'POST', ':path': '/h2/42',
      'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)),
    }, payload);
    assert.equal(response.headers[':status'], 201);
    assert.deepEqual(JSON.parse(response.body), { id: '42', body: { ok: true }, requestId: true, transport: 'http2' });
    assert.equal(server.diagnostics().requestsFinished, 1);
    assert.equal(app.metrics().requestsTotal, 1);
    assert.equal(app.metrics().activeRequests, 0);
  } finally {
    client.close();
    await server.gracefulClose({ timeoutMs: 1_000 });
    await app.close();
  }
});

test('HTTP/2 adapter enforces body and active-stream limits with protocol-native responses', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  app.post('/upload', (_req, res) => res.send('ok'));
  const server = createHttp2Server(app, { maxBodyBytes: 4, maxActiveStreams: 1 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = http2.connect(`http://127.0.0.1:${server.address().port}`);
  try {
    const response = await request(client, {
      ':method': 'POST', ':path': '/upload', 'content-length': '10', 'content-type': 'text/plain',
    }, '0123456789');
    assert.equal(response.headers[':status'], 413);
    assert.match(response.body, /HTTP2_BODY_LIMIT/);
  } finally {
    client.close();
    await server.gracefulClose({ timeoutMs: 1_000 });
    await app.close();
  }
});
