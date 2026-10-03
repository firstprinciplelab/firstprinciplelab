'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('managed server exposes health, diagnostics and graceful drain without breaking native Server APIs', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  const entered = deferred();
  const release = deferred();
  app.get('/slow', async (_req, res) => {
    entered.resolve();
    await release.promise;
    res.send('done');
  });
  app.get('/fast', (_req, res) => res.send('fast'));

  const runtime = await startApp(app);
  try {
    assert.equal(typeof runtime.server.address, 'function');
    assert.equal(typeof runtime.server.gracefulClose, 'function');
    assert.equal(runtime.server.health().ready, true);

    const slow = runtime.request({ path: '/slow' });
    await entered.promise;
    assert.equal(runtime.server.activeRequests, 1);

    runtime.server.beginDrain();
    assert.equal(runtime.server.isDraining(), true);
    const rejected = await runtime.request({ path: '/fast', headers: { accept: 'application/json' } });
    assert.equal(rejected.status, 503);
    assert.equal(rejected.json().code, 'HTTP_SERVER_DRAINING');

    const closing = runtime.server.gracefulClose({ timeoutMs: 2_000 });
    release.resolve();
    assert.equal((await slow).body, 'done');
    const result = await closing;
    assert.equal(result.activeRequests, 0);
    assert.equal(runtime.server.listening, false);
  } finally {
    release.resolve();
    await app.close();
  }
});

test('handler deadlines abort request context and return a structured timeout', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production', server: { handlerTimeout: 15, timeoutDestroyDelay: 100 } });
  app.get('/deadline', async (req, res) => {
    await sleep(60);
    req.throwIfAborted();
    res.send('late');
  });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/deadline', headers: { accept: 'application/json' } });
    assert.equal(response.status, 408);
    assert.equal(response.json().code, 'HTTP_HANDLER_TIMEOUT');
    assert.equal(runtime.server.diagnostics().requestsTimedOut, 1);
  } finally { await runtime.close(); }
});

test('server capacity rejects excess concurrent requests with Retry-After', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production', server: { maxActiveRequests: 1 } });
  const entered = deferred();
  const release = deferred();
  app.get('/hold', async (_req, res) => { entered.resolve(); await release.promise; res.send('released'); });
  const runtime = await startApp(app);
  try {
    const first = runtime.request({ path: '/hold' });
    await entered.promise;
    const second = await runtime.request({ path: '/hold', headers: { accept: 'application/json' } });
    assert.equal(second.status, 503);
    assert.equal(second.headers['retry-after'], '1');
    assert.match(second.headers['x-request-id'], /^[A-Za-z0-9._~:@+-]+$/);
    assert.equal(second.json().code, 'HTTP_REQUEST_CAPACITY');
    assert.equal(second.json().requestId, second.headers['x-request-id']);
    assert.equal(app.metrics().requestsTotal, 2);
    release.resolve();
    assert.equal((await first).body, 'released');
    assert.equal(runtime.server.diagnostics().requestsStarted, 2);
    assert.equal(runtime.server.diagnostics().requestsFinished, 2);
    assert.equal(app.metrics().errorsTotal, 1);
  } finally { release.resolve(); await runtime.close(); }
});

test('client parser errors produce bounded 400/431 responses instead of uncaught failures', async () => {
  const app = rawnodeHttp();
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app, { server: { maxHeaderSize: 256 } });
  try {
    const malformed = await runtime.raw('NOT HTTP\r\n\r\n');
    assert.match(malformed, /^HTTP\/1\.1 400 Bad Request/m);

    const oversized = await runtime.raw(`GET / HTTP/1.1\r\nHost: test\r\nX-Large: ${'x'.repeat(1024)}\r\n\r\n`);
    assert.match(oversized, /^HTTP\/1\.1 (400 Bad Request|431 Request Header Fields Too Large)/m);
  } finally { await runtime.close(); }
});
