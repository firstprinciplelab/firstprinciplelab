'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

test('groups compose prefix, name, middleware, constraints, metadata and URL generation', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  const calls = [];
  app.group({ prefix: '/api', name: 'api.', middleware: [(_req, _res, next) => { calls.push('group'); next(); }], meta: { api: true } }, () => {
    app.get('/users/:id', (req, res) => res.json({ id: req.params.id })).name('users.show').whereNumber('id').meta({ resource: 'users' });
  });
  assert.equal(app.url('api.users.show', { id: 42, include: 'roles' }), '/api/users/42?include=roles');
  const route = app.routeByName('api.users.show');
  assert.equal(route.meta.api, true);
  assert.equal(route.meta.resource, 'users');
  const runtime = await startApp(app);
  try {
    assert.equal((await runtime.request({ path: '/api/users/42' })).status, 200);
    assert.equal((await runtime.request({ path: '/api/users/nope' })).status, 404);
    assert.deepEqual(calls, ['group']);
  } finally { await runtime.close(); }
});

test('named routes support UUID constraints, aliases and route inspection', async () => {
  const app = rawnodeHttp();
  const auth = (_req, _res, next) => next();
  app.aliasMiddleware('auth', auth);
  app.get('/records/:id', 'auth', (req, res) => res.send(req.params.id))
    .name('records.show')
    .whereUuid('id')
    .tag('records', 'api')
    .version('v1');
  const uuid = '7d444840-9dc0-11d1-b245-5ffdce74fad2';
  const runtime = await startApp(app);
  try {
    const accepted = await runtime.request({ path: `/records/${uuid}`, headers: { 'accept-version': 'v1' } });
    assert.equal(accepted.status, 200);
    const rejected = await runtime.request({ path: '/records/123', headers: { 'accept-version': 'v1' } });
    assert.equal(rejected.status, 404);
    const explanation = app.explain('GET', `/records/${uuid}`);
    assert.equal(explanation.routes[0].name, 'records.show');
    assert.match(app.printRoutes(), /records\.show/);
  } finally { await runtime.close(); }
});

test('resource and apiResource generate controller descriptors and conventional names', async () => {
  const app = rawnodeHttp();
  class Controller {
    index(_req, res) { res.send('index'); }
    show(req, res) { res.send(`show:${req.params.post}`); }
    store(_req, res) { res.status(201).send('store'); }
    update(req, res) { res.send(`update:${req.params.post}`); }
    destroy(_req, res) { res.status(204).send(); }
  }
  const controller = new Controller();
  app.apiResource('/posts', controller, { name: 'posts', param: 'post' });
  const runtime = await startApp(app);
  try {
    assert.equal((await runtime.request({ path: '/posts' })).body, 'index');
    assert.equal((await runtime.request({ path: '/posts/7' })).body, 'show:7');
    assert.equal((await runtime.request({ method: 'POST', path: '/posts' })).status, 201);
    assert.equal((await runtime.request({ method: 'PATCH', path: '/posts/7' })).body, 'update:7');
    assert.equal((await runtime.request({ method: 'DELETE', path: '/posts/7' })).status, 204);
    assert.equal(app.url('posts.show', { post: 3 }), '/posts/3');
  } finally { await runtime.close(); }
});

test('route timeout aborts request context and reaches the error boundary', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.get('/slow', async (req, _res) => {
    await sleep(40);
    req.throwIfAborted();
  }).timeout(10);
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/slow', headers: { accept: 'application/json' } });
    assert.equal(response.status, 408);
    assert.equal(response.json().code, 'ROUTE_TIMEOUT');
  } finally { await runtime.close(); }
});

test('strict route freeze rejects late mutation after readiness', async () => {
  const app = rawnodeHttp({ profile: 'strict' });
  app.get('/', (_req, res) => res.send('ok'));
  await app.ready();
  assert.throws(() => app.get('/late', (_req, res) => res.send('late')), /frozen/i);
  await app.close();
});
