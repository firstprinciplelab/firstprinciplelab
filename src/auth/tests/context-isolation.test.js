'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestAuth, requestContext, user } from './helpers/create-auth.js';

test('request contexts isolate guards and users across concurrent requests', async () => {
  const first = user('1');
  const second = user('2');
  const { auth } = createTestAuth({ users: [first, second] });
  const a = requestContext({ id: 'request-a' });
  const b = requestContext({ id: 'request-b' });
  try {
    const ca = auth.context(a, { force: true });
    const cb = auth.context(b, { force: true });
    await ca.setUser(first, 'web');
    assert.equal((await ca.user('web')).id, '1');
    assert.equal(await cb.user('web'), null);
    assert.notEqual(ca.contextId, cb.contextId);
    assert.equal(a.req.user.id, '1');
    assert.equal(b.req.user, null);
  } finally { await auth.close(); }
});

test('concurrent user resolution is deduplicated per request and guard', async () => {
  const account = user('1');
  let reads = 0;
  const { auth } = createTestAuth({
    config: { providers: { users: { driver: 'counting', users: [] } } },
  });
  auth.provider('counting', () => ({
    async retrieveById(id) { reads++; await Promise.resolve(); return String(id) === '1' ? account : null; },
    async retrieveByCredentials() { return account; },
    async validateCredentials() { return true; },
    async close() {},
  }));
  const ctx = requestContext({ sessionValues: { login_web: '1' } });
  try {
    const requestAuth = auth.context(ctx, { force: true });
    const values = await Promise.all(Array.from({ length: 50 }, () => requestAuth.user('web')));
    assert.equal(reads, 1);
    assert.equal(values.every((value) => value?.id === '1'), true);
    requestAuth.close('test-complete');
    assert.equal(requestAuth.closed, true);
    assert.equal(ctx.req.authContext, null);
  } finally { await auth.close(); }
});
