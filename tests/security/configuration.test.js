'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SecurityConfiguration, resolveSecurityProfile } from '../../src/security/index.js';

test('security profiles are immutable and progressively fail closed', () => {
  const enterprise = resolveSecurityProfile('enterprise');
  const production = resolveSecurityProfile('production');
  assert.equal(Object.isFrozen(enterprise), true);
  assert.equal(enterprise.policies.unknown, 'deny');
  assert.equal(production.failClosed, true);
  assert.equal(production.audit.failClosed, true);
  assert.ok(production.boot.minimumScore > enterprise.boot.minimumScore);
});

test('configuration normalizes duration, byte, risk, and profile settings', () => {
  const config = new SecurityConfiguration({
    profile: 'compat',
    posture: { timeoutMs: '2s' },
    audit: { queueMaxBytes: '2mb', chain: { enabled: false } },
    risk: { challengeAt: 40, denyAt: 70, quarantineAt: 90 },
  });
  assert.equal(config.get('posture.timeoutMs'), 2_000);
  assert.equal(config.get('audit.queueMaxBytes'), 2_000_000);
  assert.deepEqual(
    [config.get('risk.challengeAt'), config.get('risk.denyAt'), config.get('risk.quarantineAt')],
    [40, 70, 90],
  );
  assert.equal(config.toJSON().profile, 'compat');
});

test('production refuses missing required control-plane keys', () => {
  assert.throws(
    () => new SecurityConfiguration({ profile: 'production', audit: { chain: { enabled: true, key: null } } }),
    (error) => error?.code === 'SECURITY_AUDIT_KEY_REQUIRED',
  );
  assert.doesNotThrow(() => new SecurityConfiguration({
    profile: 'production',
    audit: { chain: { enabled: true, key: 'a'.repeat(32) } },
    cluster: { enabled: false },
  }));
});

test('enterprise development defaults keep boot posture and event ingestion opt-in', () => {
  const config = new SecurityConfiguration({
    profile: 'enterprise',
    environment: 'development',
    audit: { chain: { enabled: false } },
  });
  assert.equal(config.profile.boot.runPosture, false);
  assert.equal(config.get('posture.runOnBoot'), false);
  assert.equal(config.get('eventBridge.enabled'), false);
  assert.equal(config.get('keys.discoverOnBoot'), false);
  assert.equal(config.get('audit.logger.minSeverity'), 'high');
  assert.equal(config.get('eventBridge.maxPayloadBytes'), 32 * 1024);
});

test('production profile retains boot posture while allowing bounded event controls', () => {
  const config = new SecurityConfiguration({
    profile: 'production',
    environment: 'production',
    audit: { chain: { enabled: true, key: 'a'.repeat(32) } },
    eventBridge: {
      enabled: true,
      queueMaxItems: 64,
      maxPayloadBytes: '8kb',
      overflow: 'drop-new',
      minSeverity: 'high',
    },
  });
  assert.equal(config.profile.boot.runPosture, true);
  assert.equal(config.get('eventBridge.enabled'), true);
  assert.equal(config.get('eventBridge.queueMaxItems'), 64);
  assert.equal(config.get('eventBridge.maxPayloadBytes'), 8_000);
  assert.equal(config.get('eventBridge.minSeverity'), 'high');
});
