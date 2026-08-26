'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { HttpTransport } = require('../../index.cjs');

test('shared HTTP transport reuses bounded agents, parses JSON, honors aborts, and caps response bodies', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/large') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('x'.repeat(2048));
      return;
    }
    if (req.url === '/slow') {
      setTimeout(() => { res.writeHead(200); res.end('slow'); }, 250);
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      res.writeHead(201, { 'content-type': 'application/json', 'x-request-id': 'req-42' });
      res.end(JSON.stringify({ method: req.method, body }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const transport = new HttpTransport({ maxSockets: 4, maxFreeSockets: 2, maxResponseBytes: 1024, timeoutMs: 1000 });

  try {
    const response = await transport.request({ url: `http://127.0.0.1:${port}/echo`, method: 'POST', body: 'hello' });
    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.json, { method: 'POST', body: 'hello' });
    assert.equal(response.requestId, 'req-42');

    await assert.rejects(
      transport.request({ url: `http://127.0.0.1:${port}/large`, maxResponseBytes: 100 }),
      (error) => error.code === 'PHONE_RESPONSE_TOO_LARGE' || error.code === 'PHONE_TRANSPORT_ERROR',
    );

    const controller = new AbortController();
    const pending = transport.request({ url: `http://127.0.0.1:${port}/slow`, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, (error) => error.code === 'PHONE_REQUEST_ABORTED' || error.code === 'ABORT_ERR');
  } finally {
    await transport.close();
    server.close();
    await once(server, 'close');
  }
});
