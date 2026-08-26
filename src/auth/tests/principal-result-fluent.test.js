'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthPrincipal, AuthenticationResult, AuthenticationStatus } from '../index.js';
import { createTestAuth, requestContext, user } from './helpers/create-auth.js';

test('immutable principals preserve identity, assurance, scopes, and actor/subject separation', () => {
  const actor = user('admin');
  const subject = user('42');
  const principal = AuthPrincipal.fromUser(subject, {
    guard: 'web', mechanism: 'password', methods: ['password', 'totp'], assurance: 'mfa',
    abilities: ['orders.*'], tenantId: 'tenant-a', actor,
  });
  assert.equal(principal.authenticated, true);
  assert.equal(principal.subjectId, '42');
  assert.equal(principal.actorId, 'admin');
  assert.equal(principal.impersonating, true);
  assert.equal(principal.hasAssurance('mfa'), true);
  assert.equal(principal.can('orders.read'), true);
  assert.equal(Object.isFrozen(principal), true);
});

test('structured result retains legacy user and boolean semantics', () => {
  const principal = AuthPrincipal.fromUser(user('1'), { guard: 'api', mechanism: 'token', assurance: 1 });
  const result = AuthenticationResult.authenticated(principal);
  assert.equal(result.status, AuthenticationStatus.AUTHENTICATED);
  assert.equal(result.legacyBoolean(), true);
  assert.equal(result.legacyUser().id, '1');
  const denied = AuthenticationResult.failure(AuthenticationStatus.ACCOUNT_LOCKED);
  assert.equal(denied.legacyBoolean(), false);
  assert.equal(denied.statusCode, 423);
});

test('fluent authentication and token builders delegate to the compatibility manager', async () => {
  const account = user('1');
  const { auth } = createTestAuth({ users: [account] });
  const context = requestContext();
  try {
    const result = await auth.attempting({ email: account.email, password: 'password' }).via('web').in(context).remember(false).result();
    assert.equal(result.authenticated, true);
    assert.equal(result.user.id, '1');
    const token = await auth.tokensFor(account).named('test').abilities('orders.read').expiresIn('1h').create();
    assert.match(token.token, /\|/);
    assert.deepEqual(token.accessToken.abilities, ['orders.read']);
    assert.equal(await auth.for(context).via('web').check(), true);
  } finally { await auth.close(); }
});
