'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FakeSession,
  FakeSessionClock,
  FaultInjectingStore,
  MemoryStore,
  SessionManager,
  SessionRecorder,
  SessionRequestHarness,
  createReadOnlySessionMiddleware,
} from '../../index.js';

test('FakeSession and FakeSessionClock support controller-level tests', () => {
  const session = new FakeSession({ count: 1 });
  session.set('user.name', 'Ada').withInput({ email: 'a@example.test' });
  assert.equal(session.get('user.name'), 'Ada');
  assert.equal(session.old('email'), 'a@example.test');
  assert.equal(new FakeSessionClock(100).advance(25).now(), 125);
});

test('fault store injects deterministic failures', async () => {
  const base = new MemoryStore();
  const store = new FaultInjectingStore(base, { rules: { get: { error: new Error('injected'), onCall: 1 } } });
  await assert.rejects(() => store.get('id'), /injected/);
  assert.equal(await store.get('id'), null);
  await base.close();
});

test('read-only middleware and recorder compose with the request harness', async () => {
  const store = new MemoryStore();
  const manager = new SessionManager({ profile: 'test', secret: 'r'.repeat(64), store, ownsStore: false });
  const middleware = createReadOnlySessionMiddleware({ manager });
  const harness = new SessionRequestHarness({ middleware });
  const recorder = new SessionRecorder();
  try {
    const request = await harness.open();
    assert.throws(() => request.session.set('x', 1), (error) => error?.code === 'SESSION_READ_ONLY');
    const entry = recorder.capture(request.req);
    assert.equal(entry.dirty, false);
    await request.finish();
  } finally { await manager.close(); }
});
