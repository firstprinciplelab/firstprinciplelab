'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('registration order is preserved across middleware and route tries', async () => {
  const app = rawnodeHttp();
  const calls = [];
  app.get('/ordered/:id', (_req, _res, next) => { calls.push('route-1'); next('route'); });
  app.use('/ordered/:name', (req, _res, next) => { calls.push(`middleware:${req.params.name}`); next(); });
  app.get('/ordered/static', (_req, res) => { calls.push('route-2'); res.send('ok'); });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/ordered/static' });
    assert.equal(response.body, 'ok');
    assert.deepEqual(calls, ['route-1', 'middleware:static', 'route-2']);
  } finally { await runtime.close(); }
});

test('static, parameter and wildcard branches preserve route-specific parameter names', async () => {
  const app = rawnodeHttp();
  app.get('/users/:id', (req, _res, next) => { req.first = req.params.id; next('route'); });
  app.get('/users/:name', (req, res) => res.json({ first: req.first, name: req.params.name }));
  app.get('/assets/*', (req, res) => res.json({ wildcard: req.params[0] }));
  const runtime = await startApp(app);
  try {
    assert.deepEqual((await runtime.request({ path: '/users/ada' })).json(), { first: 'ada', name: 'ada' });
    assert.deepEqual((await runtime.request({ path: '/assets/a/b/c.js' })).json(), { wildcard: 'a/b/c.js' });
  } finally { await runtime.close(); }
});

test('HEAD falls back to GET while explicit HEAD retains registration ordering', async () => {
  const app = rawnodeHttp();
  app.get('/head-fallback', (_req, res) => res.send('payload'));
  app.head('/head-explicit', (_req, res) => res.set('X-Route', 'HEAD').send('head'));
  app.get('/head-explicit', (_req, res) => res.set('X-Route', 'GET').send('get'));
  const runtime = await startApp(app);
  try {
    const fallback = await runtime.request({ method: 'HEAD', path: '/head-fallback' });
    assert.equal(fallback.status, 200);
    assert.equal(fallback.body, '');
    assert.equal(fallback.headers['content-length'], '7');
    const explicit = await runtime.request({ method: 'HEAD', path: '/head-explicit' });
    assert.equal(explicit.headers['x-route'], 'HEAD');
    assert.equal(explicit.body, '');
  } finally { await runtime.close(); }
});

test('ALL routes match every HTTP method', async () => {
  const app = rawnodeHttp();
  app.all('/all', (req, res) => res.send(req.method));
  const runtime = await startApp(app);
  try {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      const response = await runtime.request({ method, path: '/all' });
      assert.equal(response.body, method);
    }
  } finally { await runtime.close(); }
});

test('mounted routers trim and restore URL, baseUrl and params', async () => {
  const app = rawnodeHttp();
  const child = rawnodeHttp.Router({ mergeParams: true });
  const observations = [];
  app.use((req, _res, next) => {
    observations.push({ stage: 'before', url: req.url, baseUrl: req.baseUrl, params: { version: req.params?.version, id: req.params?.id } });
    next();
  });
  child.get('/users/:id', (req, _res, next) => {
    observations.push({ stage: 'child', url: req.url, baseUrl: req.baseUrl, params: { version: req.params?.version, id: req.params?.id } });
    next('router');
  });
  app.use('/api/:version', child);
  app.get('/api/:version/users/:id', (req, res) => {
    observations.push({ stage: 'after', url: req.url, baseUrl: req.baseUrl, params: { version: req.params?.version, id: req.params?.id } });
    res.send('ok');
  });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/api/v2/users/9?x=1' });
    assert.equal(response.body, 'ok');
    assert.deepEqual(observations, [
      { stage: 'before', url: '/api/v2/users/9?x=1', baseUrl: '', params: { version: undefined, id: undefined } },
      { stage: 'child', url: '/users/9?x=1', baseUrl: '/api/v2', params: { version: 'v2', id: '9' } },
      { stage: 'after', url: '/api/v2/users/9?x=1', baseUrl: '', params: { version: 'v2', id: '9' } },
    ]);
  } finally { await runtime.close(); }
});
