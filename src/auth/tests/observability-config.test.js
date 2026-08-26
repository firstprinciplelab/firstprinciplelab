'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthConfiguration, AuthMetrics, AuthAudit } from '../index.js';
import { assertNoCredentialLeak } from '../testing/index.js';
import { createTestConfig } from './helpers/create-auth.js';

test('configuration is frozen, redacted, fingerprinted, and reports dangerous drift', () => {
  const config = new AuthConfiguration(createTestConfig([], {
    profile: 'production',
    guards: { jwt: { fallbackToPayload: true, queryKey: 'token', verify: { algorithms: [] } } },
    credentials: { conflictPolicy: 'first-success', allowQueryTokens: true },
    limiter: { driver: 'memory' },
    mfa: { enabled: true, store: 'memory' },
    audit: { enabled: false, required: true, failClosed: false },
    studio: { enabled: true, host: '0.0.0.0', mutations: true },
  }), { strict: false });
  const report = config.diagnose({ production: true });
  assert.equal(Object.isFrozen(config.toJSON()), true);
  assert.match(config.fingerprint, /^[a-f0-9]{64}$/);
  assert.ok(report.errors.some((entry) => entry.code === 'AUTH_CREDENTIAL_CONFLICT_POLICY'));
  assert.ok(report.errors.some((entry) => entry.code === 'AUTH_MEMORY_MFA'));
  assert.ok(report.errors.some((entry) => entry.code === 'AUTH_AUDIT_REQUIRED_DISABLED'));
  assert.ok(report.errors.some((entry) => entry.code === 'AUTH_STUDIO_REMOTE_BIND'));
  assertNoCredentialLeak(config.redacted());
});

test('metrics cap cardinality and never expose arbitrary identity labels', () => {
  const metrics = new AuthMetrics({ maxSeries: 16, allowedLabels: { login_total: ['guard', 'outcome'] } });
  for (let index = 0; index < 40; index++) metrics.inc('login_total', { guard: `guard-${index}`, userId: `user-${index}` });
  const snapshot = metrics.snapshot();
  assert.ok(snapshot.series <= 16);
  assert.ok(snapshot.rejectedSeries > 0 || snapshot.rejectedLabels > 0);
  assert.equal(metrics.prometheus().includes('user-'), false);
});

test('audit redacts credentials and applies bounded overflow policy', async () => {
  const audit = new AuthAudit({ enabled: true, maxItems: 2, maxBytes: 4_096, overflow: 'drop-new', autoFlush: false });
  try {
    await audit.record('auth:test', { password: 'secret', token: 'token', safe: 'ok' });
    await audit.record('auth:test:2', { safe: 'ok' });
    await audit.record('auth:test:3', { safe: 'dropped' });
    const snapshot = audit.snapshot();
    assert.equal(snapshot.queue.items, 2);
    assert.ok(snapshot.stats.dropped >= 1);
    assertNoCredentialLeak(snapshot);
  } finally { await audit.close({ drain: false }); }
});
