'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import rawnodeHttp, { createFetchHandler, createNodeHandler, dispatchFetch } from '../../src/index.js';
import { request, sleep } from '../helpers/http.js';

test('node adapter embeds RawNode in an existing native HTTP server', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  app.get('/embedded/:id', (req, res) => res.status(201).json({ id: req.params.id, adapter: 'node' }));

  const server = http.createServer(createNodeHandler(app));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await request({ host: '127.0.0.1', port: server.address().port, path: '/embedded/42' });
    assert.equal(response.status, 201);
    assert.deepEqual(response.json(), { id: '42', adapter: 'node' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
  }
});

test('fetch adapter supports JSON request bodies, headers and RawNode response helpers', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  app.use(rawnodeHttp.json({ limit: '32kb' }));
  app.post('/fetch/:id', (req, res) => {
    res.status(202).set('X-Adapter', 'fetch').json({ id: req.params.id, body: req.body, requestId: !!req.id });
  });

  const handler = createFetchHandler(app);
  const response = await handler(new Request('https://edge.example.test/fetch/7?mode=test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-request-id': 'edge-request' },
    body: JSON.stringify({ ok: true }),
  }));

  assert.equal(response.status, 202);
  assert.equal(response.headers.get('x-adapter'), 'fetch');
  assert.deepEqual(await response.json(), { id: '7', body: { ok: true }, requestId: true });
  await app.close();
});

test('fetch adapter decodes native chunked responses and preserves status metadata', async () => {
  const app = rawnodeHttp({ profile: 'compat' });
  app.get('/stream', async (_req, res) => {
    res.status(206).type('text/plain');
    res.write('alpha');
    await Promise.resolve();
    res.end('-omega');
  });

  const response = await dispatchFetch(app, new Request('http://local.test/stream'));
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(await response.text(), 'alpha-omega');
  await app.close();
});

test('fetch adapter applies a hard body limit before dispatch', async () => {
  const app = rawnodeHttp();
  app.post('/upload', (_req, res) => res.send('ok'));
  await assert.rejects(
    () => dispatchFetch(app, new Request('http://local.test/upload', { method: 'POST', body: '0123456789' }), { maxBodyBytes: 4 }),
    (error) => error?.status === 413 && error?.code === 'FETCH_BODY_LIMIT',
  );
  await app.close();
});

test('fetch adapter applies a hard response limit before returning an unbounded in-memory response', async () => {
  const app = rawnodeHttp();
  app.get('/large', (_req, res) => res.send('x'.repeat(128)));
  await assert.rejects(
    () => dispatchFetch(app, new Request('http://local.test/large'), { maxResponseBytes: 64 }),
    (error) => error?.status === 502 && error?.code === 'FETCH_RESPONSE_LIMIT',
  );
  await app.close();
});

test('fetch adapter completes application readiness and route freezing before dispatch', async () => {
  const app = rawnodeHttp({ profile: 'ultra' });
  let ready = false;
  app.addHook('onReady', async () => {
    await Promise.resolve();
    ready = true;
  });
  app.get('/ready', (_req, res) => res.json({ ready }));

  assert.equal(app._ready, false);
  assert.equal(app._frozen, false);
  const response = await dispatchFetch(app, new Request('http://local.test/ready'));
  assert.deepEqual(await response.json(), { ready: true });
  assert.equal(app._ready, true);
  assert.equal(app._frozen, true);
  await app.close();
});

test('Node and Fetch adapters participate in request context, response hooks, and metrics', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  const finished = [];
  app.addHook('onResponse', (req, _res, meta) => {
    finished.push({ transport: req.context?.transport, requestId: req.id, status: meta.statusCode });
  });
  app.get('/lifecycle', (req, res) => res.json({ requestId: req.id, transport: req.context?.transport }));

  const server = http.createServer(createNodeHandler(app));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const nodeResponse = await request({ host: '127.0.0.1', port: server.address().port, path: '/lifecycle' });
    assert.equal(nodeResponse.status, 200);
    assert.equal(nodeResponse.json().transport, 'node');

    const fetchResponse = await dispatchFetch(app, new Request('https://edge.test/lifecycle'));
    assert.equal(fetchResponse.status, 200);
    assert.equal((await fetchResponse.json()).transport, 'fetch');

    assert.deepEqual(finished.map((entry) => entry.transport), ['node', 'fetch']);
    assert.ok(finished.every((entry) => entry.requestId && entry.status === 200));
    const metrics = app.metrics();
    assert.equal(metrics.requestsTotal, 2);
    assert.equal(metrics.activeRequests, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
  }
});


test('explicit Fetch adapter context forces request context without disabling the ultra hot path', async () => {
  const app = rawnodeHttp({ profile: 'ultra' });
  app.get('/adapter-context', (req, res) => res.json({
    id: req.context?.id,
    requestId: req.context?.requestId,
    transport: req.context?.transport,
    adapter: req.context?.adapter,
    invocationId: req.context?.adapterContext?.invocationId,
    contextJson: req.context?.toJSON(),
  }));

  const handler = createFetchHandler(app);
  const response = await handler(
    new Request('https://edge.test/adapter-context'),
    { invocationId: 'invoke-42' },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.ok(body.id);
  assert.equal(body.requestId, body.id);
  assert.equal(body.transport, 'fetch');
  assert.equal(body.adapter, true);
  assert.equal(body.invocationId, 'invoke-42');
  assert.equal(body.contextJson.requestId, body.id);
  assert.equal(body.contextJson.transport, 'fetch');
  assert.equal(app._fastRequestPath, true);
  await app.close();
});


test('fetch adapter aborts promptly and finalizes context, hooks, and metrics exactly once', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  const completions = [];
  app.addHook('onResponse', (req, _res, meta) => {
    completions.push({ aborted: meta.aborted, transport: req.context?.transport, active: app.metrics().activeRequests });
  });
  app.get('/abort', async (req, res) => {
    await new Promise((resolve) => req.signal.addEventListener('abort', resolve, { once: true }));
    if (!req.signal.aborted) res.send('unexpected');
  });

  const controller = new AbortController();
  const pending = dispatchFetch(app, new Request('https://edge.test/abort', { signal: controller.signal }));
  const reason = new DOMException('cancelled by test', 'AbortError');
  setTimeout(() => controller.abort(reason), 5);

  await assert.rejects(pending, (error) => error === reason || error?.name === 'AbortError');
  await sleep(0);
  assert.equal(app.metrics().activeRequests, 0);
  assert.deepEqual(completions, [{ aborted: true, transport: 'fetch', active: 0 }]);
  assert.equal(app.diagnostics().application.activeContexts, 0);
  await app.close();
});


test('Fetch adapter rejects a pre-aborted request before route dispatch', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  let dispatched = false;
  app.get('/pre-aborted', (_req, res) => {
    dispatched = true;
    res.send('unexpected');
  });

  const controller = new AbortController();
  const reason = new DOMException('cancelled before invocation', 'AbortError');
  controller.abort(reason);

  await assert.rejects(
    () => dispatchFetch(app, new Request('https://edge.test/pre-aborted', { signal: controller.signal })),
    (error) => error === reason || error?.name === 'AbortError',
  );
  assert.equal(dispatched, false);
  assert.equal(app.metrics().activeRequests, 0);
  assert.equal(app.diagnostics().application.activeContexts, 0);
  await app.close();
});
