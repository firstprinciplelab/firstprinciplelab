'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { HttpClient } from '../src/fs/http/HttpClient.js';

async function body(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function server(handler) {
  const instance = http.createServer(handler);
  instance.listen(0, '127.0.0.1');
  await once(instance, 'listening');
  const address = instance.address();
  return {
    instance,
    url: `http://127.0.0.1:${address.port}`,
    close: async () => { instance.close(); await once(instance, 'close'); },
  };
}

function client(options = {}) {
  return new HttpClient({
    retries: 2,
    retryDelayMs: 1,
    maxRetryDelayMs: 2,
    network: { mode: 'compat', allowHttp: true, allowPrivateNetworks: true },
    ...options,
  });
}

test('HTTP client retries bounded safe reads and honors Retry-After classification', async (t) => {
  let requests = 0;
  const target = await server((_req, res) => {
    requests++;
    if (requests === 1) {
      res.writeHead(503, { 'retry-after': '0' });
      res.end('retry');
    } else {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    }
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  const result = await transport.request({ url: `${target.url}/object`, method: 'GET' });
  assert.equal(await body(result.res), 'ok');
  assert.equal(requests, 2);
});

test('HTTP client does not blindly retry an ambiguous streamed mutation', async (t) => {
  let requests = 0;
  const target = await server((req, _res) => {
    requests++;
    req.on('data', () => {});
    req.on('end', () => req.socket.destroy());
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  await assert.rejects(
    transport.request({ url: `${target.url}/object`, method: 'PUT', body: Buffer.from('payload') }),
    /socket|reset|hang up|closed|ECONNRESET/i,
  );
  assert.equal(requests, 1);
});

test('HTTP client may retry a replayable idempotent write after an explicit server rejection', async (t) => {
  let requests = 0;
  const target = await server((req, res) => {
    requests++;
    req.resume();
    req.on('end', () => {
      if (requests === 1) { res.writeHead(503); res.end('retry'); }
      else { res.writeHead(200); res.end('stored'); }
    });
  });
  t.after(target.close);
  const transport = client();
  t.after(() => transport.close());
  const result = await transport.request({
    url: `${target.url}/object`,
    method: 'PUT',
    body: Buffer.from('payload'),
    idempotencyKey: 'op-1',
  });
  assert.equal(await body(result.res), 'stored');
  assert.equal(requests, 2);
});
