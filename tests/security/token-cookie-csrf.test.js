'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SessionManager,
  SessionRequestHarness,
  FakeSessionClock,
  SessionSerializer,
  parseCookieHeader,
} from '../../index.js';

const secret = 's'.repeat(64);

test('v3 stateless tokens roundtrip and enforce cryptographic expiry', async () => {
  const clock = new FakeSessionClock(1_000_000);
  const manager = new SessionManager({ profile: 'stateless', secret, clock, ttlMs: 1_000, token: { writeVersion: 3, audience: 'tests', namespace: 'security', clockSkewMs: 0 } });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd' });
  try {
    await harness.request({}, (session) => session.set('user', 42));
    const valid = await harness.open();
    assert.equal(valid.session.get('user'), 42);
    await valid.finish();
    clock.advance(1_001);
    const expired = await harness.open();
    assert.equal(expired.session.get('user'), null);
    assert.equal(expired.req.sessionCoordinator.meta.invalidToken, true);
    await expired.finish();
  } finally { await manager.close(); }
});

test('key rotation reads a retired key and marks the cookie for reissue', async () => {
  const old = 'o'.repeat(64); const primary = 'n'.repeat(64);
  const writer = new SessionManager({ profile: 'stateless', secret: old, token: { writeVersion: 3, audience: 'rotate', namespace: 'tests' } });
  const token = writer.tokenForStateless({ ok: true }, {}, { secure: false });
  const reader = new SessionManager({
    profile: 'stateless',
    keys: [{ id: 'new', secret: primary, primary: true }, { id: 'old', secret: old }],
    token: { writeVersion: 3, audience: 'rotate', namespace: 'tests' },
  });
  try {
    const loaded = await reader.getSession(`sid=${token}`, { secure: false });
    assert.equal(loaded.session.ok, true);
    assert.equal(loaded.shouldRekey, true);
  } finally { await writer.close(); await reader.close(); }
});

test('request-aware __Host auto prefix is both emitted and subsequently read', async () => {
  const manager = new SessionManager({
    profile: 'stateless', secret, cookieName: 'sid',
    cookieOptions: { secure: 'auto', prefixPolicy: 'auto', path: '/', httpOnly: true, sameSite: 'Lax' },
    token: { writeVersion: 3, audience: 'prefix', namespace: 'tests' },
  });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd', secure: true });
  try {
    await harness.request({}, (session) => session.set('secure', true));
    assert.equal(harness.cookieJar.has('__Host-sid'), true);
    const request = await harness.open({ secure: true });
    assert.equal(request.session.get('secure'), true);
    await request.finish();
  } finally { await manager.close(); }
});

test('duplicate-cookie policies are bounded and deterministic', () => {
  const header = 'sid=first; theme=dark; sid=last';
  assert.equal(parseCookieHeader(header, { duplicate: 'first' }).cookies.sid, 'first');
  assert.equal(parseCookieHeader(header, { duplicate: 'last' }).cookies.sid, 'last');
  assert.equal(parseCookieHeader(header, { duplicate: 'reject' }).rejected, 'duplicate');
  assert.equal(parseCookieHeader('x='.padEnd(500, 'a'), { maxBytes: 32 }).rejected, 'too_large');
});

test('serializer byte bounds apply before stateful persistence', () => {
  const serializer = new SessionSerializer({ maxSessionBytes: 64, maxValueBytes: 1_024, mode: 'reject' });
  assert.throws(() => serializer.prepare({ value: 'x'.repeat(500) }), (error) => error?.code === 'SESSION_MAX_BYTES');
});

test('stateless mutation after headers is rejected because it cannot be represented', async () => {
  const manager = new SessionManager({ profile: 'stateless', secret });
  const harness = new SessionRequestHarness({ manager });
  try {
    const request = await harness.open();
    request.res.flushHeaders();
    assert.throws(() => request.session.set('late', true), (error) => error?.code === 'SESSION_LATE_MUTATION');
  } finally { await manager.close(); }
});
