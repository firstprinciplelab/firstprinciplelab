'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SecurityTestHarness } from '../../src/security/testing/index.js';

test('compiled policy plans allow, challenge, and deny deterministically', async () => {
  const harness = await new SecurityTestHarness().start();
  try {
  const allow = await harness.evaluate('profile.read', ['authenticated']);
  assert.equal(allow.allowed, true);

  const challenge = await harness.evaluate('payment.confirm', ['authenticated', 'mfa'], {
    assurance: { authenticated: true, mfa: false, secureTransport: true },
  });
  assert.equal(challenge.challenge, true);
  assert.equal(challenge.code, 'SECURITY_PLAN_CHALLENGE');

    const deny = await harness.evaluate('admin.delete', ['always-deny']);
    assert.equal(deny.denied, true);
  } finally { await harness.close(); }
});

test('security context fingerprints sensitive identifiers and never retains bearer tokens', async () => {
  const harness = await new SecurityTestHarness().start();
  try {
  const context = await harness.security.context({
    operation: 'api.read',
    headers: { authorization: 'Bearer raw-secret-token', 'x-request-id': 'req-1' },
    token: { raw: 'raw-secret-token', jti: 'jti-1', claims: { sub: 'user-1' } },
    network: { ip: '203.0.113.10' },
  });
  const snapshot = JSON.stringify(context.toJSON());
  assert.equal(snapshot.includes('raw-secret-token'), false);
  assert.ok(context.token.fingerprint || context.token.jti);
    assert.equal(context.trace.requestId, 'req-1');
  } finally { await harness.close(); }
});

test('security context preserves explicit trusted assurance for synthetic operations', async () => {
  const harness = await new SecurityTestHarness().start();
  try {
    const context = await harness.security.context({
      actor: { id: 'user-42' },
      assurance: {
        authenticated: true,
        mfa: true,
        recentAuthentication: true,
        secureTransport: true,
        senderConstrained: true,
        trustedDevice: true,
        authenticationAgeMs: 500,
        level: 'aal2',
        methods: ['password', 'totp'],
      },
    });

    assert.equal(context.assurance.authenticated, true);
    assert.equal(context.assurance.mfa, true);
    assert.equal(context.assurance.recentAuthentication, true);
    assert.equal(context.assurance.secureTransport, true);
    assert.equal(context.assurance.senderConstrained, true);
    assert.equal(context.assurance.trustedDevice, true);
    assert.equal(context.assurance.authenticationAgeMs, 500);
    assert.equal(context.assurance.level, 'aal2');
    assert.deepEqual(context.assurance.methods, ['password', 'totp']);
  } finally { await harness.close(); }
});
