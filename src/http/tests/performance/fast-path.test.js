'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

test('compat and ultra profiles use the instrumentation-free request path until enterprise features are enabled', async () => {
  for (const profile of ['compat', 'ultra']) {
    const app = rawnodeHttp({ profile });
    assert.equal(app._fastRequestPath, true);
    app.get('/fast', (req, res) => {
      assert.equal(req.context, null);
      res.send('fast');
    });
    const running = await startApp(app);
    try {
      const response = await running.request({ path: '/fast' });
      assert.equal(response.status, 200);
      assert.equal(response.body, 'fast');
    } finally { await running.close(); }
  }
});

test('hooks, listeners, decorators, plugins and request context invalidate the fast path before dispatch', async () => {
  const cases = [
    (app) => app.addHook('onReady', () => {}),
    (app) => app.addHook('onRequest', () => {}),
    (app) => app.on('http:response:finished', () => {}),
    (app) => app.decorateRequest('traceValue', 1),
    (app) => app.register({ name: 'fast-path-test', register() {} }),
    (app) => app.set('context storage', true),
    (app) => app.set('metrics', true),
  ];

  for (const enable of cases) {
    const app = rawnodeHttp({ profile: 'compat' });
    assert.equal(app._fastRequestPath, true);
    enable(app);
    assert.equal(app._fastRequestPath, false);
    await app.close();
  }
});

test('ultra profile uses lightweight managed-server request accounting while retaining health and graceful close', async () => {
  const app = rawnodeHttp({ profile: 'ultra' });
  app.get('/ultra', (_req, res) => res.send('ultra'));
  const running = await startApp(app);
  try {
    assert.equal(running.server.diagnostics().requestTracking, 'lightweight');
    const response = await running.request({ path: '/ultra' });
    assert.equal(response.status, 200);
    assert.equal(response.body, 'ultra');
    assert.equal(running.server.activeRequests, 0);
    assert.equal(running.server.health().ready, true);
  } finally { await running.close(); }
});

test('onReady hooks disable the fast path and complete before the first request is dispatched', async () => {
  const app = rawnodeHttp({ profile: 'ultra' });
  let ready = false;
  app.addHook('onReady', async () => {
    await sleep(5);
    ready = true;
  });
  app.get('/ready', (_req, res) => res.json({ ready }));

  const running = await startApp(app);
  try {
    assert.equal(running.server.diagnostics().requestTracking, 'full');
    assert.deepEqual((await running.request({ path: '/ready' })).json(), { ready: true });
  } finally { await running.close(); }
});
