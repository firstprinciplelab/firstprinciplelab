'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { once } from 'node:events';
import { HttpClient, HttpAbortError, HttpBodyLimitError, HttpTimeoutError } from '../../index.js';

async function startServer() {
  const state = { retry: 0, cache: 0, etag: 0, coalesce: 0 };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/json') return json(res, 200, { ok: true, query: url.searchParams.get('q') });
    if (url.pathname === '/echo') {
      const body = await read(req);
      return json(res, 200, { method: req.method, body: JSON.parse(body || '{}'), contentType: req.headers['content-type'] });
    }
    if (url.pathname === '/redirect') { res.statusCode = 302; res.setHeader('location', '/json?q=redirected'); return res.end(); }
    if (url.pathname === '/gzip') {
      const body = zlib.gzipSync(Buffer.from(JSON.stringify({ compressed: true })));
      res.statusCode = 200; res.setHeader('content-type', 'application/json'); res.setHeader('content-encoding', 'gzip'); res.setHeader('content-length', body.length); return res.end(body);
    }
    if (url.pathname === '/retry') {
      state.retry++;
      if (state.retry < 3) return json(res, 503, { ok: false, attempt: state.retry });
      return json(res, 200, { ok: true, attempt: state.retry });
    }
    if (url.pathname === '/slow') return setTimeout(() => json(res, 200, { slow: true }), 100);
    if (url.pathname === '/abort') return setTimeout(() => json(res, 200, { late: true }), 250);
    if (url.pathname === '/large') { res.statusCode = 200; res.setHeader('content-type', 'text/plain'); return res.end('x'.repeat(4096)); }
    if (url.pathname === '/stream') {
      res.statusCode = 200; res.setHeader('content-type', 'text/plain');
      res.write('a'); setTimeout(() => res.write('b'), 5); setTimeout(() => res.end('c'), 10); return;
    }
    if (url.pathname === '/cache') { state.cache++; res.setHeader('cache-control', 'public, max-age=60'); return json(res, 200, { count: state.cache }); }
    if (url.pathname === '/etag') {
      state.etag++;
      res.setHeader('etag', '"v1"'); res.setHeader('cache-control', 'public, max-age=0');
      if (req.headers['if-none-match'] === '"v1"') { res.statusCode = 304; return res.end(); }
      return json(res, 200, { value: 'cached', count: state.etag });
    }
    if (url.pathname === '/coalesce') { state.coalesce++; return setTimeout(() => { res.setHeader('cache-control', 'public, max-age=60'); json(res, 200, { count: state.coalesce }); }, 25); }
    return json(res, 404, { error: 'not found' });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, state, base: `http://127.0.0.1:${server.address().port}` };
}

function client(overrides = {}) {
  return new HttpClient({ config: {
    profile: 'compat',
    security: { allowPrivateNetworks: true, allowLoopback: true, validateDns: true },
    retry: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2, jitter: 'none' },
    ...overrides,
  } });
}
function json(res, status, value) { const body = JSON.stringify(value); res.statusCode = status; res.setHeader('content-type', 'application/json'); res.setHeader('content-length', Buffer.byteLength(body)); res.end(body); }
async function read(stream) { const chunks = []; for await (const chunk of stream) chunks.push(chunk); return Buffer.concat(chunks).toString(); }

let fixture;
test.before(async () => { fixture = await startServer(); });
test.after(async () => { await new Promise((resolve) => fixture.server.close(resolve)); });

test('JSON, query, POST encoding, redirects, and gzip decoding use one canonical engine', async () => {
  const httpClient = client();
  try {
    const one = await httpClient.get(`${fixture.base}/json`, { params: { q: 'rawnode' } });
    assert.deepEqual(one.data, { ok: true, query: 'rawnode' });

    const echo = await httpClient.post(`${fixture.base}/echo`, { hello: 'world' });
    assert.equal(echo.data.method, 'POST');
    assert.deepEqual(echo.data.body, { hello: 'world' });
    assert.match(echo.data.contentType, /application\/json/);

    const redirected = await httpClient.get(`${fixture.base}/redirect`);
    assert.equal(redirected.data.query, 'redirected');
    assert.equal(redirected.redirects.length, 1);

    const compressed = await httpClient.get(`${fixture.base}/gzip`);
    assert.deepEqual(compressed.data, { compressed: true });
  } finally { await httpClient.close(); }
});

test('retry policy retries selected status codes within one total operation', async () => {
  fixture.state.retry = 0;
  const httpClient = client();
  try {
    const response = await httpClient.get(`${fixture.base}/retry`);
    assert.equal(response.status, 200);
    assert.equal(response.attempts, 3);
    assert.equal(fixture.state.retry, 3);
    assert.equal(httpClient.metrics.snapshot().counters.retries, 2);
  } finally { await httpClient.close(); }
});

test('phase-aware timeout and AbortSignal cancellation terminate requests', async () => {
  const httpClient = client({ retry: { enabled: false, maxAttempts: 1 } });
  try {
    await assert.rejects(() => httpClient.get(`${fixture.base}/slow`, { timeout: { headersMs: 20, totalMs: 50 } }), (error) => error instanceof HttpTimeoutError || /timeout/i.test(error.message));
    const controller = new AbortController();
    const promise = httpClient.get(`${fixture.base}/abort`, { signal: controller.signal });
    setTimeout(() => controller.abort(new HttpAbortError('cancelled by test')), 10);
    await assert.rejects(() => promise, /cancelled|aborted/i);
  } finally { await httpClient.close(); }
});

test('response limits fail before retaining oversized payloads', async () => {
  const httpClient = client({ retry: { enabled: false, maxAttempts: 1 } });
  try {
    await assert.rejects(() => httpClient.get(`${fixture.base}/large`, { limits: { maxResponseBytes: 100, maxDecompressedBytes: 100 } }), (error) => error instanceof HttpBodyLimitError);
  } finally { await httpClient.close(); }
});

test('stream responses preserve backpressure-facing readable semantics', async () => {
  const httpClient = client();
  try {
    const response = await httpClient.get(`${fixture.base}/stream`, { responseType: 'stream' });
    let value = '';
    for await (const chunk of response.data) value += chunk.toString();
    assert.equal(value, 'abc');
  } finally { await httpClient.close(); }
});

test('HTTP cache supports fresh hits, ETag revalidation, and in-flight coalescing', async () => {
  fixture.state.cache = 0; fixture.state.etag = 0; fixture.state.coalesce = 0;
  const httpClient = client({ cache: { enabled: true, defaultTtlMs: 0, coalesce: true, maxEntries: 100, maxBytes: 1024 * 1024, maxEntryBytes: 1024 * 1024 } });
  try {
    const first = await httpClient.get(`${fixture.base}/cache`);
    const second = await httpClient.get(`${fixture.base}/cache`);
    assert.equal(first.data.count, 1);
    assert.equal(second.data.count, 1);
    assert.equal(second.fromCache, true);
    assert.equal(fixture.state.cache, 1);

    const etagOne = await httpClient.get(`${fixture.base}/etag`);
    const etagTwo = await httpClient.get(`${fixture.base}/etag`);
    assert.equal(etagOne.data.value, 'cached');
    assert.equal(etagTwo.data.value, 'cached');
    assert.equal(etagTwo.cacheState, 'revalidated');
    assert.equal(fixture.state.etag, 2);

    const [a, b] = await Promise.all([httpClient.get(`${fixture.base}/coalesce`), httpClient.get(`${fixture.base}/coalesce`)]);
    assert.equal(a.data.count, 1);
    assert.equal(b.data.count, 1);
    assert.equal(fixture.state.coalesce, 1);
  } finally { await httpClient.close(); }
});
