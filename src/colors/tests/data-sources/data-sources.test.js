'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import {
  DataSource,
  DataSourceRegistry,
  HttpDataSource,
  HttpJsonDataSource,
  dataSourceDelay,
} from '../../index.js';

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  server.closeIdleConnections?.();
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

test('data-source streams are lazy, bounded, abortable, and listener-clean', async () => {
  class CounterSource extends DataSource {
    constructor() { super(); this.count = 0; }
    async read() { return ++this.count; }
  }

  const source = new CounterSource();
  const values = [];
  for await (const value of source.stream({ maxReads: 3, intervalMs: 1, unref: false })) values.push(value);
  assert.deepEqual(values, [1, 2, 3]);

  const controller = new AbortController();
  let adds = 0;
  let removes = 0;
  const signal = controller.signal;
  const originalAdd = signal.addEventListener.bind(signal);
  const originalRemove = signal.removeEventListener.bind(signal);
  signal.addEventListener = (...args) => { adds++; return originalAdd(...args); };
  signal.removeEventListener = (...args) => { removes++; return originalRemove(...args); };

  await dataSourceDelay(1, { signal, unref: false });
  assert.equal(adds, removes);

  const iterator = source.stream({ signal, maxReads: 100, intervalMs: 5, unref: false })[Symbol.asyncIterator]();
  assert.equal((await iterator.next()).done, false);
  controller.abort(new Error('stop-stream'));
  await assert.rejects(() => iterator.next(), /stop-stream/);
});

test('HTTP data sources enforce status, timeout, abort, redirects, and byte limits', async (t) => {
  const server = http.createServer((req, res) => {
    if (req.url === '/json') {
      const body = JSON.stringify({ ok: true, value: 42 });
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(body),
      });
      res.end(body);
      return;
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { location: '/json' });
      res.end();
      return;
    }
    if (req.url === '/large') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ payload: 'x'.repeat(4096) }));
      return;
    }
    if (req.url === '/bad-json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{invalid');
      return;
    }
    if (req.url === '/wrong-type') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('{"ok":true}');
      return;
    }
    if (req.url === '/slow') {
      setTimeout(() => {
        if (!res.destroyed) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('{"late":true}');
        }
      }, 100).unref?.();
      return;
    }
    res.writeHead(503, { 'content-type': 'text/plain' });
    res.end('unavailable');
  });

  const base = await listen(server);
  t.after(() => closeServer(server));

  const json = new HttpJsonDataSource({
    url: `${base}/json`,
    timeoutMs: 500,
    maxBytes: 1024,
    requireJsonContentType: true,
  });
  assert.deepEqual(await json.read(), { ok: true, value: 42 });
  const envelope = await json.read({ includeResponse: true });
  assert.equal(envelope.value.value, 42);
  assert.equal(envelope.statusCode, 200);
  assert.ok(envelope.bytes > 0);

  await assert.rejects(
    () => json.read({ url: `${base}/wrong-type` }),
    (error) => error.code === 'COLORS_DATA_SOURCE_CONTENT_TYPE',
  );
  await assert.rejects(
    () => json.read({ url: `${base}/large`, maxBytes: 64 }),
    (error) => error.code === 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE',
  );
  await assert.rejects(
    () => json.read({ url: `${base}/bad-json` }),
    (error) => error.code === 'COLORS_DATA_SOURCE_INVALID_JSON',
  );
  await assert.rejects(
    () => json.read({ url: `${base}/slow`, timeoutMs: 10 }),
    (error) => error.code === 'COLORS_DATA_SOURCE_TIMEOUT',
  );

  const external = new AbortController();
  const aborted = json.read({ url: `${base}/slow`, signal: external.signal, timeoutMs: 500 });
  external.abort(new Error('operator-cancelled'));
  await assert.rejects(() => aborted, /operator-cancelled/);

  const primitive = new HttpDataSource({ timeoutMs: 500, maxBytes: 1024, maxRedirects: 2 });
  const response = await primitive.request(`${base}/redirect`);
  assert.equal(response.statusCode, 200);
  assert.equal(response.redirects, 1);
  assert.deepEqual(JSON.parse(response.body.toString('utf8')), { ok: true, value: 42 });
  assert.deepEqual(await primitive.json(`${base}/json`), { ok: true, value: 42 });

  await assert.rejects(
    () => primitive.request(`${base}/large`, { maxBytes: 64 }),
    (error) => error.code === 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE',
  );
  await assert.rejects(
    () => primitive.request(`${base}/missing`),
    (error) => error.code === 'COLORS_DATA_SOURCE_HTTP_ERROR' && error.statusCode === 503,
  );
});

test('data-source registry resolves, snapshots, removes, and disposes exactly once', async () => {
  const registry = new DataSourceRegistry();
  let closes = 0;
  const source = {
    async read(context) { return context.value; },
    async close() { closes++; },
  };

  registry.set('primary', source).set('alias', source);
  assert.equal(await registry.read('primary', { value: 7 }), 7);
  assert.equal(registry.snapshot().size, 2);
  assert.equal(await registry.remove('primary', { close: false }), true);
  await registry.close();
  assert.equal(closes, 1);
  await registry.close();
  assert.equal(closes, 1);
  assert.throws(() => registry.set('late', source), /closed/i);
});
