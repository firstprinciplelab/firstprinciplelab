'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SessionManager,
  MemoryStore,
  SessionRequestHarness,
} from '../../index.js';

const secret = 'l'.repeat(64);

function createHarness(options = {}) {
  const store = options.store || new MemoryStore({ defaultTtlMs: 60_000 });
  const manager = new SessionManager({
    profile: 'test',
    secret,
    store,
    ownsStore: false,
    writeMode: 'beforeEnd',
    ...options,
  });
  return { store, manager, harness: new SessionRequestHarness({ manager, writeMode: 'beforeEnd' }) };
}

test('changed session persists once and unchanged request performs zero writes', async () => {
  const { store, manager, harness } = createHarness();
  try {
    await harness.request({}, (session) => session.set('user.name', 'Ada'));
    assert.equal(store.stats().sets, 1);
    const second = await harness.open();
    assert.equal(second.session.get('user.name'), 'Ada');
    const version = second.session.version;
    const writes = store.stats().sets;
    await second.finish();
    assert.equal(store.stats().sets, writes);
    assert.equal(second.session.version, version);
  } finally { await manager.close(); }
});

test('reserved application keys remain available through the fluent API', async () => {
  const { manager, harness } = createHarness();
  try {
    await harness.request({}, (session) => session.putMany({ get: 'value', set: 'setter', id: 'domain-id', version: 'domain-version' }));
    const request = await harness.open();
    assert.equal(typeof request.session.get, 'function');
    assert.equal(request.session.get('get'), 'value');
    assert.equal(request.session.get('set'), 'setter');
    assert.equal(request.session.get('id'), 'domain-id');
    assert.equal(request.session.get('version'), 'domain-version');
    await request.finish();
  } finally { await manager.close(); }
});

test('flash data lives for exactly the next request', async () => {
  const { manager, harness } = createHarness();
  try {
    await harness.request({}, (session) => session.flash('notice', 'saved'));
    const second = await harness.open();
    assert.equal(second.session.flash('notice'), 'saved');
    await second.finish();
    const third = await harness.open();
    assert.equal(third.session.flash('notice'), undefined);
    await third.finish();
  } finally { await manager.close(); }
});

test('CSRF-only sessions persist when keepCsrfWhenEmpty is enabled', async () => {
  const { store, manager, harness } = createHarness({ keepCsrfWhenEmpty: true, destroyEmpty: true });
  try {
    let token;
    await harness.request({}, (session) => { token = session.csrfToken(); });
    assert.equal(store.stats().sets, 1);
    const request = await harness.open();
    assert.equal(request.session.verifyCsrf(token), true);
    await request.finish();
  } finally { await manager.close(); }
});

test('transactions restore data and mutation revisions after rollback', async () => {
  const { manager, harness } = createHarness();
  try {
    const request = await harness.open();
    request.session.set('stable', 1);
    const before = request.session.coordinator.tracker?.revision?.() ?? null;
    await assert.rejects(() => request.session.transaction(async (session) => {
      session.set('stable', 2);
      session.set('temporary', true);
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(request.session.get('stable'), 1);
    assert.equal(request.session.has('temporary'), false);
    if (before != null) assert.equal(request.session.coordinator.tracker.revision(), before);
    await request.finish();
  } finally { await manager.close(); }
});

test('commit hooks fire once at durable boundaries', async () => {
  const { manager, harness } = createHarness({ conflict: 'reject' });
  try {
    const request = await harness.open();
    let before = 0; let after = 0; let destroyed = 0;
    request.session.beforeCommit(() => { before++; });
    request.session.afterCommit(() => { after++; });
    request.session.onDestroy(() => { destroyed++; });
    request.session.set('a', 1);
    await request.session.commit();
    assert.equal(before, 1);
    assert.equal(after, 1);
    await request.session.destroy('test');
    await request.session.commit();
    assert.equal(destroyed, 1);
  } finally { await manager.close(); }
});

test('security-sensitive afterEnd responses persist before the finish boundary', async () => {
  const base = new MemoryStore({ autoPrune: false });
  const { FaultInjectingStore } = await import('../../src/session/testing/FaultInjectingStore.js');
  const store = new FaultInjectingStore(base, { rules: { compareAndSwap: { delayMs: 25 } } });
  const manager = new SessionManager({
    profile: 'test',
    secret,
    store,
    ownsStore: false,
    conflict: 'reject',
    writeMode: 'afterEnd',
    commit: { securitySensitiveBeforeEnd: true },
    logger: { error() {}, warn() {} },
  });
  const harness = new SessionRequestHarness({ manager });
  try {
    const request = await harness.open();
    request.session.put('user_id', 'u1').commitRequired('login');
    const id = request.session.id;
    let durableAtFinish = false;
    request.res.once('finish', () => { durableAtFinish = base.sessions.has(id); });
    await request.finish();
    assert.equal(durableAtFinish, true);
    assert.ok(request.res.getHeader('set-cookie'));
  } finally { await manager.close(); }
});

test('failed security-sensitive beforeEnd commit does not issue a session cookie', async () => {
  const base = new MemoryStore({ autoPrune: false });
  const { FaultInjectingStore } = await import('../../src/session/testing/FaultInjectingStore.js');
  const store = new FaultInjectingStore(base, { rules: { compareAndSwap: { error: new Error('durability unavailable') } } });
  const manager = new SessionManager({
    profile: 'test',
    secret,
    store,
    ownsStore: false,
    conflict: 'reject',
    writeMode: 'afterEnd',
    commit: { securitySensitiveBeforeEnd: true },
    logger: { error() {}, warn() {} },
  });
  const harness = new SessionRequestHarness({ manager });
  try {
    const request = await harness.open();
    request.session.put('user_id', 'u1').commitRequired('login');
    const finished = new Promise((resolve) => request.res.once('finish', resolve));
    request.res.end();
    await finished;
    assert.equal(request.res.statusCode, 500);
    assert.equal(request.res.getHeader('set-cookie'), undefined);
    await assert.rejects(() => request.res.sessionCoordinator.wait(), /durability unavailable/);
  } finally { await manager.close(); }
});

test('a new stateful session cannot be allocated after headers are sent', async () => {
  const { manager, harness } = createHarness({ writeMode: 'afterEnd' });
  try {
    const request = await harness.open();
    request.res.write('partial');
    assert.throws(
      () => request.session.put('late', true),
      (error) => error?.code === 'SESSION_ID_AFTER_HEADERS',
    );
    await request.finish();
  } finally { await manager.close(); }
});

test('request aliases and response flash helpers remain fluent and persist for the next request', async () => {
  const manager = new SessionManager({ profile: 'test', secret, store: new MemoryStore({ autoPrune: false }), ownsStore: true });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd' });
  try {
    const first = await harness.open();
    assert.equal(first.req.sessionId, first.req.sessionID);
    assert.equal(first.res.with('notice', 'saved'), first.res);
    assert.equal(first.res.withInput({ email: 'rawnode@example.test' }), first.res);
    assert.equal(first.res.withErrors({ email: ['Required'] }, 'login'), first.res);
    await first.finish();

    const second = await harness.open();
    assert.equal(second.session.flash('notice'), 'saved');
    assert.equal(second.session.old('email'), 'rawnode@example.test');
    assert.deepEqual(second.session.errors('login'), { email: ['Required'] });
    await second.finish();
  } finally { await manager.close(); }
});
