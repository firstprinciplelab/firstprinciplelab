'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function expectContinueRequest({ port, path = '/', body = 'hello' }) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST', path,
      headers: { Expect: '100-continue', 'Content-Type': 'text/plain', 'Content-Length': Buffer.byteLength(body) },
    });
    let continued = false;
    req.once('continue', () => { continued = true; req.end(body); });
    req.once('response', (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ continued, status: res.statusCode, body: Buffer.concat(chunks).toString(), headers: res.headers }));
    });
    req.once('error', reject);
    req.flushHeaders();
  });
}

function upgradeRequest({ port, path = '/upgrade' }) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const chunks = [];
    socket.setTimeout(2_000, () => socket.destroy(new Error('upgrade timeout')));
    socket.once('connect', () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: rawnode-test\r\n\r\n`);
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.once('end', () => resolve(Buffer.concat(chunks).toString('latin1')));
    socket.once('close', () => resolve(Buffer.concat(chunks).toString('latin1')));
    socket.once('error', reject);
  });
}

test('managed server preserves native API while exposing health, diagnostics and readiness', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.get('/', (_req, res) => res.send('ok'));
  const server = app.listen({ port: 0, host: '127.0.0.1', server: { noDelay: true } });
  await server.whenListening();
  await server.ready();
  try {
    assert.equal(server instanceof http.Server, true);
    assert.equal(server.listening, true);
    assert.equal(typeof server.gracefulClose, 'function');
    assert.equal(typeof server.registerUpgrade, 'function');
    assert.equal(server.health().ready, true);
    assert.equal(server.diagnostics().requestsStarted, 0);
    assert.equal(app.health().ready, true);
    assert.equal(app.diagnostics().servers.length, 1);
  } finally { await app.close({ timeoutMs: 1_000 }); }
  assert.equal(server.health().live, false);
});

test('handler deadlines abort request context, run timeout hooks and return a correlated 408', async () => {
  let timeoutSignal = null;
  let timeoutHook = null;
  const app = rawnodeHttp({ profile: 'enterprise', env: 'production' });
  app.addHook('onTimeout', (req, _res, error) => {
    timeoutSignal = req.signal;
    timeoutHook = error;
  });
  app.get('/slow', async (req, res) => {
    await sleep(80);
    if (!req.signal.aborted) res.send('late');
  });
  const runtime = await startApp(app, { server: { timeouts: { handlerTimeout: 15, timeoutDestroyDelay: 100 } } });
  try {
    const response = await runtime.request({ path: '/slow', headers: { accept: 'application/json' } });
    assert.equal(response.status, 408);
    assert.equal(response.json().code, 'HTTP_HANDLER_TIMEOUT');
    assert.ok(response.json().requestId);
    assert.equal(response.headers['x-request-id'], response.json().requestId);
    assert.equal(timeoutSignal?.aborted, true);
    assert.equal(timeoutHook?.code, 'HTTP_HANDLER_TIMEOUT');
    const diagnostics = runtime.server.diagnostics();
    assert.equal(diagnostics.requestsTimedOut, 1);
  } finally { await runtime.close(); }
});

test('request-target limits and Host requirements are enforced before routing with precise statuses', async () => {
  const app = rawnodeHttp({ profile: 'enterprise', env: 'production' });
  app.get('*', (_req, res) => res.send('ok'));
  const runtime = await startApp(app, { server: { limits: { maxRequestTargetBytes: 12, maxPathSegments: 2 }, requireHostHeader: true } });
  try {
    const target = await runtime.request({ path: '/this-is-too-long', headers: { accept: 'application/json' } });
    assert.equal(target.status, 414);
    assert.equal(target.json().code, 'HTTP_REQUEST_TARGET_LIMIT');

    const segments = await runtime.request({ path: '/a/b/c', headers: { accept: 'application/json' } });
    assert.equal(segments.status, 400);
    assert.equal(segments.json().code, 'HTTP_PATH_SEGMENT_LIMIT');

    const missing11 = await runtime.raw('GET / HTTP/1.1\r\nConnection: close\r\nAccept: application/json\r\n\r\n');
    assert.match(missing11, /^HTTP\/1\.1 400 /);
    assert.match(missing11, /Connection: close/i);

    const allowed10 = await runtime.raw('GET / HTTP/1.0\r\nConnection: close\r\n\r\n');
    assert.match(allowed10, /^HTTP\/1\.1 200 /);
  } finally { await runtime.close(); }
});

test('maximum active requests rejects overload while allowing the admitted request to finish', async () => {
  const admitted = deferred();
  const release = deferred();
  const app = rawnodeHttp({ profile: 'enterprise', env: 'production' });
  app.get('/work', async (_req, res) => {
    admitted.resolve();
    await release.promise;
    res.send('done');
  });
  const runtime = await startApp(app, { server: { limits: { maxActiveRequests: 1 } } });
  try {
    const firstPromise = runtime.request({ path: '/work' });
    await admitted.promise;
    assert.equal(runtime.server.activeRequests, 1);

    const overloaded = await runtime.request({ path: '/work', headers: { accept: 'application/json' } });
    assert.equal(overloaded.status, 503);
    assert.equal(overloaded.headers['retry-after'], '1');
    assert.equal(overloaded.json().code, 'HTTP_REQUEST_CAPACITY');

    release.resolve();
    const first = await firstPromise;
    assert.equal(first.status, 200);
    assert.equal(first.body, 'done');
    assert.equal(runtime.server.activeRequests, 0);
  } finally {
    release.resolve();
    await runtime.close();
  }
});

test('graceful shutdown enters drain state, waits for admitted work and is idempotent', async () => {
  const admitted = deferred();
  const release = deferred();
  const lifecycle = [];
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.addHook('onDrain', () => lifecycle.push('drain'));
  app.addHook('onClose', () => lifecycle.push('close'));
  app.get('/slow', async (_req, res) => {
    admitted.resolve();
    await release.promise;
    res.send('complete');
  });
  const runtime = await startApp(app);
  const requestPromise = runtime.request({ path: '/slow' });
  await admitted.promise;

  const closeOne = app.close({ timeoutMs: 1_000 });
  const closeTwo = app.close({ timeoutMs: 1_000 });
  assert.equal(closeOne, closeTwo);
  assert.equal(runtime.server.isDraining(), true);
  assert.equal(app.health().draining, true);
  await sleep(10);
  assert.equal(runtime.server.activeRequests, 1);

  release.resolve();
  const response = await requestPromise;
  assert.equal(response.body, 'complete');
  const health = await closeOne;
  assert.equal(health.live, false);
  assert.deepEqual(lifecycle, ['drain', 'close']);
  assert.equal(runtime.server.activeRequests, 0);
});

test('Expect: 100-continue policies can admit or reject request bodies before consumption', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.post('/accepted', rawnodeHttp.text(), (req, res) => res.send(req.body));
  app.post('/rejected', (_req, res) => res.send('never'));
  const runtime = await startApp(app, {
    server: {
      checkContinue(req, res) {
        if (req.url === '/rejected') {
          res.statusCode = 417;
          res.end('Expectation Failed');
          return false;
        }
        return true;
      },
    },
  });
  try {
    const accepted = await expectContinueRequest({ port: runtime.port, path: '/accepted', body: 'continued' });
    assert.equal(accepted.continued, true);
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body, 'continued');

    const rejected = await expectContinueRequest({ port: runtime.port, path: '/rejected', body: 'blocked' });
    assert.equal(rejected.continued, false);
    assert.equal(rejected.status, 417);
    assert.equal(rejected.body, 'Expectation Failed');
  } finally { await runtime.close(); }
});

test('malformed HTTP receives bounded clientError responses and diagnostics', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app, { server: { limits: { maxHeaderSize: 128 } } });
  try {
    const malformed = await runtime.raw('GET / HTTP/1.1\r\nHost: localhost\r\nBroken Header\r\n\r\n');
    assert.match(malformed, /^HTTP\/1\.1 400 Bad Request/);

    const overflow = await runtime.raw(`GET / HTTP/1.1\r\nHost: localhost\r\nX-Huge: ${'x'.repeat(1024)}\r\n\r\n`);
    assert.match(overflow, /^HTTP\/1\.1 431 Request Header Fields Too Large/);
    const diagnostics = runtime.server.diagnostics();
    assert.ok(diagnostics.lastError);
    assert.ok(app.diagnostics().runtime.counts['HTTP-CLIENT-ERROR'] || app.diagnostics().runtime.counts['HTTP_CLIENT_ERROR']);
  } finally { await runtime.close(); }
});

test('upgrade registry selects exact and priority handlers and tracks upgraded sockets', async () => {
  const app = rawnodeHttp();
  const server = app.createServer();
  server.registerUpgrade('*', (_req, socket) => {
    socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: fallback\r\n\r\nfallback');
  }, { priority: -10 });
  server.registerUpgrade('/upgrade', (_req, socket) => {
    socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: rawnode-test\r\n\r\nselected');
  }, { priority: 10 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    const selected = await upgradeRequest({ port, path: '/upgrade' });
    assert.match(selected, /^HTTP\/1\.1 101 Switching Protocols/);
    assert.match(selected, /selected$/);

    const fallback = await upgradeRequest({ port, path: '/other' });
    assert.match(fallback, /Upgrade: fallback/);
    assert.match(fallback, /fallback$/);
    await sleep(5);
    assert.equal(server.activeUpgrades, 0);
  } finally { await app.close({ timeoutMs: 1_000 }); }
});

test('non-forcing graceful shutdown fails at the deadline instead of waiting forever', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  app.get('/held', async (_req, res) => {
    await held;
    if (!res.destroyed) res.send('done');
  });

  const runtime = await startApp(app);
  const pending = runtime.request({ path: '/held' }).catch(() => null);
  while (runtime.server.activeRequests === 0) await new Promise((resolve) => setImmediate(resolve));

  await assert.rejects(
    () => runtime.server.gracefulClose({ timeoutMs: 10, force: false }),
    (error) => error?.code === 'HTTP_SHUTDOWN_TIMEOUT' && error?.details?.forced === false,
  );

  release();
  runtime.server.closeAllConnections?.();
  await pending;
  await new Promise((resolve) => {
    if (!runtime.server.listening) return resolve();
    runtime.server.once('close', resolve);
  });
});

test('ultra server dynamically falls back to full lifecycle when runtime features are enabled', async () => {
  const app = rawnodeHttp({ profile: 'ultra' });
  let responses = 0;
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    assert.equal(runtime.server.diagnostics().requestTracking, 'lightweight');
    const initial = await runtime.request({ path: '/' });
    assert.equal(initial.status, 200);
    assert.equal(app.metrics().requestsTotal, 0);

    app.enable('metrics');
    app.addHook('onResponse', () => { responses++; });
    const instrumented = await runtime.request({ path: '/' });
    assert.equal(instrumented.status, 200);
    assert.equal(responses, 1);
    assert.equal(app.metrics().requestsTotal, 1);
    assert.equal(app.metrics().activeRequests, 0);
    assert.deepEqual(runtime.server.diagnostics().requestPathCounts, { lightweight: 1, full: 1 });
    assert.equal(runtime.server.diagnostics().fastPathActive, false);
  } finally {
    await runtime.close();
  }
});
