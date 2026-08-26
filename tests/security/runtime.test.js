'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSecurity } from '../../src/security/index.js';

test('complete runtime starts, evaluates, reports metrics, and shuts down', async () => {
  const security = createSecurity({ configuration: {
    profile: 'compat',
    audit: { sinks: ['memory'], chain: { enabled: false } },
    posture: { runOnBoot: false },
    context: { fingerprintKey: 'runtime-test-key-runtime-test-key' },
    studio: { enabled: true },
  } });
  await security.start({ posture: false, cluster: false, events: false });
  const decision = await security.evaluate('account.read', { actor: { id: 'u1' }, subject: { id: 'u1' }, assurance: { authenticated: true } }, { policies: ['authenticated'], global: false, capabilities: false });
  assert.equal(decision.allowed, true);
  assert.match(security.metrics.prometheus(), /rawnode_security_policy_decisions_total/);
  const snapshot = await security.studio.snapshot({ surface: false });
  assert.equal(snapshot.health.live, true);
  await security.close();
  assert.equal(security.closed, true);
});
