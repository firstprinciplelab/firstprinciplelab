'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryAdmissionStore, SecurityAdmissionManager, SecurityRiskEngine } from '../../src/security/index.js';
import { FakeSecurityClock } from '../../src/security/testing/index.js';

test('token-bucket admission applies wildcard policies and returns retry metadata', async () => {
  const clock = new FakeSecurityClock(1_000);
  const store = new MemoryAdmissionStore({ clock, maxEntries: 100 });
  const admission = new SecurityAdmissionManager({
    store,
    default: { capacity: 100, refillPerSecond: 0 },
    policies: [{ id: 'login', match: { operation: 'auth.*' }, capacity: 2, refillPerSecond: 0, dimensions: ['subject'] }],
  });
  const context = { subject: { id: 'u1' }, tenant: { id: 't1' }, network: { ip: '127.0.0.1' } };
  assert.equal((await admission.admit('auth.login', context)).allowed, true);
  assert.equal((await admission.admit('auth.login', context)).allowed, true);
  const denied = await admission.admit('auth.login', context);
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterMs > 0);
  await admission.close();
});

test('risk engine decays signals and crosses challenge/deny/quarantine thresholds', () => {
  const clock = new FakeSecurityClock(10_000);
  const risk = new SecurityRiskEngine({ clock, challengeAt: 20, denyAt: 40, quarantineAt: 60, decayHalfLifeMs: 1_000 });
  assert.equal(risk.addSignal('subject-1', { severity: 'high', weight: 25 }).effect, 'challenge');
  assert.equal(risk.addSignal('subject-1', { severity: 'high', weight: 20 }).effect, 'deny');
  assert.equal(risk.addSignal('subject-1', { severity: 'critical', weight: 20 }).effect, 'quarantine');
  clock.advance(10_000);
  assert.equal(risk.evaluate('subject-1').effect, 'allow');
});
