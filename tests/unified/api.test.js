'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import Unified from '#rawnode-unified';
import { httpRequest } from './helpers.js';

test('default export preserves the callable HTTP application and static helpers', async () => {
  const app = Unified();
  try {
    assert.equal(typeof app, 'function');
    assert.equal(app.http, app);
    assert.equal(typeof app.get, 'function');
    assert.equal(typeof app.createServer, 'function');
    assert.equal(typeof Unified.json, 'function');
    assert.equal(typeof Unified.urlencoded, 'function');
    assert.ok(app.ws && app.tcp && app.udp && app.unified);
  } finally { await app.close(); }
});

test('callback listen is compatible and start/listen are explicitly alternative APIs', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.send('callback-ok'));
  const called = new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', resolve);
    assert.equal(server, app.unified);
  });
  await called;
  try {
    const response = await httpRequest(app.address().port);
    assert.equal(response.body, 'callback-ok');
    assert.throws(() => app.start({ port: 0 }), /alternative startup APIs/i);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('concurrent start and close calls share lifecycle promises', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  const first = app.start({ host: '127.0.0.1', port: 0 });
  const second = app.start({ host: '127.0.0.1', port: 0 });
  assert.equal(first, second);
  await first;
  const closingOne = app.close({ timeoutMs: 2_000 });
  const closingTwo = app.close({ timeoutMs: 2_000 });
  assert.equal(closingOne, closingTwo);
  await closingOne;
  assert.equal(app.health().state, 'closed');
});

test('gracefulClose, snapshot, and plugin hooks are additive unified APIs', async () => {
  const hooks = [];
  const app = Unified({
    tcp: { clusterBroadcast: false },
    plugins: [{
      name: 'contract-probe',
      async beforeStart() { hooks.push('beforeStart'); },
      async afterStart() { hooks.push('afterStart'); },
      async beforeClose() { hooks.push('beforeClose'); },
      async afterClose() { hooks.push('afterClose'); },
    }],
  });
  app.get('/', (_req, res) => res.send('plugin-ok'));
  await app.start({ host: '127.0.0.1', port: 0, protocols: { http: true, websocket: false, tcp: false, udp: false } });
  const snapshot = app.snapshot();
  assert.equal(snapshot.state, 'listening');
  assert.equal(snapshot.health.startedAt > 0, true);
  assert.equal(snapshot.health.degraded, false);
  assert.equal(snapshot.health.addresses.tcp.port, app.address().port);
  await app.gracefulClose({ timeoutMs: 2_000 });
  assert.deepEqual(hooks, ['beforeStart', 'afterStart', 'beforeClose', 'afterClose']);
});

test('repeated start after listening is idempotent and does not bind a second endpoint', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  const first = await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: true },
  });
  try {
    const before = first.addresses();
    const second = await app.start({ host: '127.0.0.1', port: 0 });
    assert.equal(second, first);
    assert.deepEqual(second.addresses(), before);
    assert.equal(second.metricsSnapshot().starts, 1);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('repeated close after closure is idempotent and preserves the terminal snapshot', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: false },
  });
  const first = app.close({ timeoutMs: 2_000 });
  const second = app.close({ timeoutMs: 2_000 });
  assert.equal(first, second);
  const health = await first;
  assert.equal(health.state, 'closed');
  assert.equal(health.live, false);
  assert.equal(health.draining, false);
  assert.deepEqual(await app.close(), health);
});

test('original HTTP-only application usage remains network compatible', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  app.get('/users/:id', (req, res) => res.json({ id: req.params.id, query: req.query }));
  app.post('/echo', Unified.json({ limit: '64kb' }), (req, res) => res.status(201).json(req.body));
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: false },
  });
  try {
    const get = await httpRequest(app.address().port, '/users/42?active=yes');
    assert.equal(get.statusCode, 200);
    assert.deepEqual(JSON.parse(get.body), { id: '42', query: { active: 'yes' } });
    const post = await httpRequest(app.address().port, '/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ok: true }),
    });
    assert.equal(post.statusCode, 201);
    assert.deepEqual(JSON.parse(post.body), { ok: true });
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('unified profiles map to valid native protocol profiles', async () => {
  for (const profile of ['ultra', 'safe', 'strict', 'production']) {
    const app = Unified({ profile, tcp: { clusterBroadcast: false } });
    await app.start({
      host: '127.0.0.1',
      port: 0,
      protocols: { http: true, websocket: false, tcp: true, udp: false },
    });
    try {
      assert.equal(app.health().ready, true);
      assert.equal(app.unified.lastOptions.protocolProfiles.tcp, ['ultra'].includes(profile) ? 'compat' : 'enterprise');
      assert.equal(app.ws.options.profile, profile === 'strict' ? 'strict' : (profile === 'ultra' ? 'compat' : 'production'));
      if (profile !== 'ultra') assert.equal(app.udp.options.handshake.mode, 'required');
    } finally { await app.close({ timeoutMs: 2_000 }); }
  }
});

test('invalid unified profiles fail with a typed configuration error', () => {
  assert.throws(
    () => Unified({ profile: 'fastest-magic' }),
    (error) => error?.code === 'UNIFIED_PROFILE_INVALID',
  );
});

test('close requested during startup waits for the transaction and closes cleanly', async () => {
  const app = Unified({ tcp: { clusterBroadcast: false } });
  const nativeListen = app.udp.listen.bind(app.udp);
  app.udp.listen = async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return nativeListen(...args);
  };
  const starting = app.start({ host: '127.0.0.1', port: 0 });
  const closing = app.close({ timeoutMs: 2_000 });
  const [startedServer, closedHealth] = await Promise.all([starting, closing]);
  assert.equal(startedServer, app.unified);
  assert.equal(closedHealth.state, 'closed');
  assert.equal(app.health().state, 'closed');
});
