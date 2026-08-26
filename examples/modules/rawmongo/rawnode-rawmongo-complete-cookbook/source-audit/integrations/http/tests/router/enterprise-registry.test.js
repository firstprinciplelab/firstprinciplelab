'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';


test('domain placeholders expose tenant parameters without leaking across requests', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.get('/dashboard', (req, res) => res.json({ tenant: req.domainParams.tenant }))
    .domain('{tenant}.example.test');
  const running = await startApp(app);
  try {
    const acme = await running.request({ path: '/dashboard', headers: { host: 'acme.example.test' } });
    assert.equal(acme.status, 200);
    assert.deepEqual(acme.json(), { tenant: 'acme' });

    const rejected = await running.request({ path: '/dashboard', headers: { host: 'example.test' } });
    assert.equal(rejected.status, 404);
  } finally {
    await running.close();
  }
});

test('strict versioned routes require a matching request version', async () => {
  const app = rawnodeHttp({ profile: 'strict' });
  app.get('/versioned', (_req, res) => res.send('v2')).version('v2');
  const running = await startApp(app);
  try {
    const missing = await running.request({ path: '/versioned' });
    assert.equal(missing.status, 404);

    const wrong = await running.request({ path: '/versioned', headers: { 'accept-version': 'v1' } });
    assert.equal(wrong.status, 404);

    const matching = await running.request({ path: '/versioned', headers: { 'accept-version': 'v2' } });
    assert.equal(matching.status, 200);
    assert.equal(matching.body, 'v2');
  } finally {
    await running.close();
  }
});

test('route compilation creates an immutable manifest and freezes fluent mutation', () => {
  const app = rawnodeHttp({ profile: 'safe' });
  app.get('/users/:id', (_req, res) => res.end()).whereNumber('id').name('users.show');
  app.post('/users', (_req, res) => res.end()).name('users.store');
  app.get('/users/:id', (_req, res) => res.end());

  const duplicate = app.diagnostics().router.find((entry) => entry.type === 'duplicate-route');
  assert.equal(duplicate.path, '/users/:id');

  const manifest = app.manifest();
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.routeCount, 3);
  assert.equal(manifest.namedRouteCount, 2);
  assert.deepEqual({ ...manifest.methods }, { GET: 2, POST: 1 });
  assert.equal(Object.isFrozen(manifest), true);
  assert.equal(Object.isFrozen(manifest.routes), true);

  app.freezeRoutes();
  assert.throws(() => app.middleware(() => {}), /frozen/i);
  assert.throws(() => app.group({ prefix: '/late' }, () => {}), /frozen/i);
});

test('preHandler hooks may terminate dispatch without running the route handler', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  let handlerCalls = 0;
  app.addHook('preHandler', (_req, res) => {
    res.status(202).send('intercepted');
    return false;
  });
  app.get('/work', (_req, res) => {
    handlerCalls++;
    res.send('handler');
  });

  const running = await startApp(app);
  try {
    const response = await running.request({ path: '/work' });
    assert.equal(response.status, 202);
    assert.equal(response.body, 'intercepted');
    assert.equal(handlerCalls, 0);
  } finally {
    await running.close();
  }
});
