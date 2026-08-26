'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthenticationStatus } from '../index.js';
import { createTestAuth, createFakeHashDelegate, requestContext, user } from './helpers/create-auth.js';

test('password authentication performs one KDF-equivalent verification for known and unknown users', async () => {
  const delegate = createFakeHashDelegate();
  const account = user('1');
  const { auth } = createTestAuth({ users: [account], hasher: delegate });
  try {
    await auth.identity().passwordAuthenticator.warmup();
    delegate.calls.verify = 0;
    const known = await auth.authenticateCredentials(requestContext(), { email: account.email, password: 'password' }, { login: false, throttle: false });
    const knownCalls = delegate.calls.verify;
    delegate.calls.verify = 0;
    const unknown = await auth.authenticateCredentials(requestContext(), { email: 'missing@example.test', password: 'password' }, { login: false, throttle: false });
    const unknownCalls = delegate.calls.verify;
    assert.equal(known.authenticated, true);
    assert.equal(unknown.status, AuthenticationStatus.CREDENTIALS_INVALID);
    assert.equal(knownCalls, 1);
    assert.equal(unknownCalls, 1);
  } finally { await auth.close(); }
});

test('account eligibility blocks locked, deleted, inactive, and cross-tenant accounts', async () => {
  const accounts = [
    user('locked', { email: 'locked@example.test', locked_at: new Date() }),
    user('deleted', { email: 'deleted@example.test', deleted_at: new Date() }),
    user('inactive', { email: 'inactive@example.test', status: 'disabled' }),
    user('tenant', { email: 'tenant@example.test', tenant_id: 'a' }),
  ];
  const { auth } = createTestAuth({ users: accounts, config: { providers: { users: { tenantField: 'tenant_id' } } } });
  try {
    const locked = await auth.authenticateCredentials(requestContext(), { email: 'locked@example.test', password: 'password' }, { login: false, throttle: false });
    const deleted = await auth.authenticateCredentials(requestContext(), { email: 'deleted@example.test', password: 'password' }, { login: false, throttle: false });
    const inactive = await auth.authenticateCredentials(requestContext(), { email: 'inactive@example.test', password: 'password' }, { login: false, throttle: false });
    const tenant = await auth.authenticateCredentials(requestContext({ tenantId: 'b' }), { email: 'tenant@example.test', password: 'password' }, { login: false, throttle: false });
    assert.equal(locked.status, AuthenticationStatus.ACCOUNT_LOCKED);
    assert.equal(deleted.status, AuthenticationStatus.ACCOUNT_DELETED);
    assert.equal(inactive.status, AuthenticationStatus.ACCOUNT_DISABLED);
    assert.equal(tenant.status, AuthenticationStatus.TENANT_DENIED);
  } finally { await auth.close(); }
});

test('login throttles are isolated by tenant', async () => {
  const { auth } = createTestAuth({ config: { limiter: { maxAttempts: 1, decay: '1m' } } });
  try {
    const a = await auth.authenticateCredentials(requestContext({ tenantId: 'a', headers: { 'x-forwarded-for': '10.0.0.1' } }), { email: 'missing@example.test', password: 'bad' }, { login: false });
    const b = await auth.authenticateCredentials(requestContext({ tenantId: 'b', headers: { 'x-forwarded-for': '10.0.0.1' } }), { email: 'missing@example.test', password: 'bad' }, { login: false });
    assert.equal(a.status, AuthenticationStatus.CREDENTIALS_INVALID);
    assert.equal(b.status, AuthenticationStatus.CREDENTIALS_INVALID);
  } finally { await auth.close(); }
});
