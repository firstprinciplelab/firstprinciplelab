'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

test('plugins, hooks and decorators share one request lifecycle and are closed exactly once', async () => {
  const calls = [];
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.register({
    name: 'foundation',
    register(instance) { calls.push('register'); instance.decorate('service', { name: 'core' }); },
    async boot() { calls.push('boot'); },
    async ready() { calls.push('ready'); },
    async drain() { calls.push('drain'); },
    async close() { calls.push('close'); },
  });
  app.decorateRequest('requestToken', () => ({ created: Date.now() }), { factory: true });
  app.decorateResponse('replyTag', 'rawnode');
  app.addHook('onRequest', (req) => { calls.push(`request:${req.id}`); });
  app.addHook('onResponse', (req, _res, meta) => { calls.push(`response:${req.id}:${meta.statusCode}`); });
  app.get('/', (req, res) => res.json({ service: req.app.service.name, tagged: res.replyTag, token: !!req.requestToken, id: req.id }));

  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/', headers: { 'x-request-id': 'known-request-id' } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json(), { service: 'core', tagged: 'rawnode', token: true, id: 'known-request-id' });
    assert.equal(response.headers['x-request-id'], 'known-request-id');
  } finally {
    await runtime.close();
    await app.close();
  }

  assert.deepEqual(calls.filter((value) => ['register', 'boot', 'ready', 'drain', 'close'].includes(value)), [
    'register', 'boot', 'ready', 'drain', 'close',
  ]);
  assert.ok(calls.some((value) => value === 'request:known-request-id'));
  assert.ok(calls.some((value) => value === 'response:known-request-id:200'));
});

test('AsyncLocalStorage context survives awaited operations and remains isolated per request', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.get('/context/:value', async (req, res) => {
    const before = app.context();
    await sleep(req.params.value === 'one' ? 20 : 5);
    const after = app.context();
    res.json({ req: req.id, before: before?.id, after: after?.id, value: req.params.value });
  });
  const runtime = await startApp(app);
  try {
    const [one, two] = await Promise.all([
      runtime.request({ path: '/context/one', headers: { 'x-request-id': 'ctx-one' } }),
      runtime.request({ path: '/context/two', headers: { 'x-request-id': 'ctx-two' } }),
    ]);
    assert.deepEqual(one.json(), { req: 'ctx-one', before: 'ctx-one', after: 'ctx-one', value: 'one' });
    assert.deepEqual(two.json(), { req: 'ctx-two', before: 'ctx-two', after: 'ctx-two', value: 'two' });
    assert.equal(app.context(), null);
  } finally { await runtime.close(); }
});

test('profile changes preserve explicit application settings and error diagnostics', async () => {
  const app = rawnodeHttp({ profile: 'compat', settings: { 'query max keys': 7 }, env: 'production' });
  app.set('custom-flag', 'kept');
  app.profile('enterprise');
  assert.equal(app.get('query max keys'), 7);
  assert.equal(app.get('custom-flag'), 'kept');
  assert.equal(app.get('automatic options'), true);

  app.get('/boom', () => { throw new Error('diagnostic failure'); });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/boom', headers: { accept: 'application/json' } });
    assert.equal(response.status, 500);
    assert.ok(app.diagnostics().runtime.recent.some((entry) => entry.code === 'HTTP-ERROR' || entry.code === 'HTTP_ERROR'));
  } finally { await runtime.close(); }
});
