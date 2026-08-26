'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp, { ConfigurationError, parseTraceParent } from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

test('plugins register, boot and become ready in dependency order, then drain and close in reverse order', async () => {
  const calls = [];
  const app = rawnodeHttp({ profile: 'enterprise' });

  app.register({
    name: 'foundation',
    async register(instance) {
      await sleep(2);
      calls.push('foundation:register');
      instance.decorate('foundationValue', 42);
    },
    boot() { calls.push('foundation:boot'); },
    ready() { calls.push('foundation:ready'); },
    drain() { calls.push('foundation:drain'); },
    close() { calls.push('foundation:close'); },
  });
  app.register({
    name: 'feature',
    requires: ['foundation'],
    register(instance) {
      calls.push('feature:register');
      instance.get('/plugin', (_req, res) => res.json({ value: instance.foundationValue }));
    },
    boot() { calls.push('feature:boot'); },
    ready() { calls.push('feature:ready'); },
    drain() { calls.push('feature:drain'); },
    close() { calls.push('feature:close'); },
  });

  await app.ready();
  assert.deepEqual(calls, [
    'foundation:register',
    'feature:register',
    'foundation:boot',
    'foundation:ready',
    'feature:boot',
    'feature:ready',
  ]);
  assert.equal(app.foundationValue, 42);
  assert.equal(app.health().ready, true);

  const runtime = await startApp(app);
  try {
    assert.deepEqual((await runtime.request({ path: '/plugin' })).json(), { value: 42 });
  } finally {
    await runtime.close();
  }

  assert.deepEqual(calls.slice(-4), ['foundation:drain', 'feature:drain', 'feature:close', 'foundation:close']);
  assert.equal(app.health().live, false);
});

test('plugin duplicate, missing dependency and late registration are deterministic configuration errors', async () => {
  const app = rawnodeHttp();
  app.register({ name: 'one' });
  assert.throws(() => app.register({ name: 'one' }), (error) => error instanceof ConfigurationError && error.code === 'DUPLICATE_PLUGIN');
  assert.equal(app.register({ name: 'one' }, { duplicate: 'ignore' }), app);
  assert.throws(() => app.register({ name: 'dependent', requires: ['missing'] }), (error) => error.code === 'PLUGIN_DEPENDENCY_MISSING');
  await app.ready();
  assert.throws(() => app.register({ name: 'late' }), (error) => error.code === 'APPLICATION_ALREADY_READY');
  await app.close();
});

test('hook priorities, request phases, onSend waterfalls, errors and response completion compose predictably', async () => {
  const calls = [];
  const app = rawnodeHttp({ profile: 'safe', hooks: { errorPolicy: 'propagate' } });
  app.addHook('onRequest', () => { calls.push('request:low'); }, { priority: -10 });
  app.addHook('onRequest', async () => { await Promise.resolve(); calls.push('request:high'); }, { priority: 10 });
  app.addHook('preRouting', () => { calls.push('routing'); });
  app.addHook('preHandler', (_req, _res, route) => { calls.push(`handler:${route.name}`); });
  app.addHook('onSend', (_req, _res, body) => { calls.push('send:one'); return `${body}!`; }, { priority: 10 });
  app.addHook('onSend', (_req, _res, body) => { calls.push('send:two'); return `[${body}]`; });
  app.addHook('onResponse', (_req, _res, meta) => { calls.push(`response:${meta.statusCode}`); });
  app.addHook('onError', (error, _req, res) => {
    calls.push(`error:${error.message}`);
    res.status(418).send('hooked');
    return false;
  });
  app.get('/ok', (_req, res) => res.send('body')).name('ok');
  app.get('/fail', () => { throw new Error('boom'); });

  const runtime = await startApp(app);
  try {
    const ok = await runtime.request({ path: '/ok' });
    assert.equal(ok.body, '[body!]');
    assert.deepEqual(calls.slice(0, 7), [
      'request:high', 'request:low', 'routing', 'handler:ok', 'send:one', 'send:two', 'response:200',
    ]);

    const fail = await runtime.request({ path: '/fail' });
    assert.equal(fail.status, 418);
    assert.equal(fail.body, '[hooked!]');
    assert.ok(calls.includes('error:boom'));
  } finally { await runtime.close(); }
});

test('isolated hook errors are diagnosed without failing requests', async () => {
  const app = rawnodeHttp({ profile: 'safe', hooks: { errorPolicy: 'isolate' }, diagnostics: { historyLimit: 8 } });
  app.addHook('onRequest', () => { throw new Error('isolated hook failure'); }, { name: 'unstable' });
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    assert.equal((await runtime.request()).body, 'ok');
    const entry = app.diagnostics().runtime.recent.find((item) => item.code === 'HOOK-ERROR' || item.code === 'HOOK_ERROR');
    assert.ok(entry);
    assert.match(entry.message, /isolated hook failure/);
  } finally { await runtime.close(); }
});

test('request context propagates through awaits, validates incoming IDs, parses traceparent and supports scoped state', async () => {
  assert.deepEqual(parseTraceParent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'), {
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736', parentId: '00f067aa0ba902b7', flags: '01',
  });
  assert.equal(parseTraceParent('00-00000000000000000000000000000000-00f067aa0ba902b7-01'), null);

  const app = rawnodeHttp({ profile: 'enterprise', context: { requestId: { maxLength: 32 } } });
  app.decorateRequest('requestScoped', (req) => ({ createdFor: req.url }), { factory: true });
  app.decorateResponse('respondWithContext', function respondWithContext() {
    return this.json({ id: this.req.id });
  });
  app.get('/context', async (req, res) => {
    const before = app.currentContext();
    before.set('answer', 42).set('temporary', true);
    const hadTemporary = before.has('temporary');
    const deletedTemporary = before.delete('temporary');
    before.throwIfAborted();
    await sleep(2);
    const after = app.currentContext();
    const serialized = after.toJSON();
    res.json({
      same: before === after,
      id: req.id,
      requestId: after.requestId,
      responseId: res.context.id,
      currentId: after.id,
      createdAt: after.createdAt,
      state: after.get('answer'),
      hadTemporary,
      deletedTemporary,
      hasTemporary: after.has('temporary'),
      serialized,
      trace: after.trace,
      requestScoped: req.requestScoped,
    });
  });
  app.get('/decorated', (_req, res) => res.respondWithContext());

  const runtime = await startApp(app);
  try {
    const trusted = await runtime.request({ path: '/context', headers: {
      'x-request-id': 'valid-request-id_123',
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    } });
    const body = trusted.json();
    assert.equal(body.same, true);
    assert.equal(body.id, 'valid-request-id_123');
    assert.equal(body.requestId, body.id);
    assert.equal(body.responseId, body.id);
    assert.equal(body.currentId, body.id);
    assert.ok(Number.isFinite(body.createdAt));
    assert.equal(body.state, 42);
    assert.equal(body.hadTemporary, true);
    assert.equal(body.deletedTemporary, true);
    assert.equal(body.hasTemporary, false);
    assert.equal(body.serialized.requestId, body.id);
    assert.equal(body.serialized.transport, 'http');
    assert.equal(body.serialized.aborted, false);
    assert.equal(trusted.headers['x-request-id'], body.id);
    assert.deepEqual(body.requestScoped, { createdFor: '/context' });
    assert.equal(body.trace.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');

    const rejected = await runtime.request({ path: '/decorated', headers: { 'x-request-id': 'bad id with spaces' } });
    assert.notEqual(rejected.json().id, 'bad id with spaces');
    assert.match(rejected.json().id, /^[A-Za-z0-9._~:@+-]+$/);
    assert.equal(app.currentContext(), null);
    assert.equal(app.diagnostics().application.activeContexts, 0);
  } finally { await runtime.close(); }
});

test('enterprise profile freezes normalized configuration, enables event-loop monitoring and installs secure headers automatically', async () => {
  const app = rawnodeHttp({ profile: 'enterprise', eventLoop: { resolution: 10 } });
  app.get('/profile', (_req, res) => res.json({ profile: app.config.profile }));
  assert.equal(Object.isFrozen(app.config), true);
  assert.equal(Object.isFrozen(app.config.server), true);
  assert.equal(app.configGet('server.rejectNewRequestsWhileDraining'), true);
  assert.equal(app.eventLoop().enabled, true);

  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/profile' });
    assert.equal(response.status, 200);
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.equal(response.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(response.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.match(app.metrics('prometheus'), /rawnode_http_event_loop_delay_seconds/);
  } finally { await runtime.close(); }
});
