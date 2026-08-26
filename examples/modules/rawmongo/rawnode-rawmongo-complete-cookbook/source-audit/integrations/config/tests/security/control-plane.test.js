'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';
import { MemoryNonceStore, PatchKeyRing, createPatchEnvelope } from '../../src/enterprise/security/index.js';

function signedEnvelope(config, ring, input = {}) {
  const envelope = createPatchEnvelope({
    environment: 'development',
    application: 'test-app',
    baseVersion: config.version(),
    baseHash: config.hash(),
    sequence: input.sequence ?? 1,
    operations: input.operations || [{ op: 'set', path: 'features.alpha', value: true }],
    actor: 'test-suite',
    reason: 'contract-test'
  });
  envelope.signature = ring.sign(envelope);
  return envelope;
}

test('signed patch dry-runs, commits once, and atomically rejects replay', async () => {
  const ring = new PatchKeyRing({ hmacKey: 'k'.repeat(64), kid: '2026-primary' });
  const nonceStore = new MemoryNonceStore();
  const config = createConfig({ enterprise: {
    nonceStore,
    mutation: { allow: ['features.**'], deny: [] },
    patch: { keyRing: ring, application: 'test-app', requireSignature: true, requireBaseHash: true, requireSequence: true, allowUnsignedLocal: false }
  } });
  try {
    config.loadSnapshot({ features: { alpha: false } }, { env: 'development' });
    const envelope = signedEnvelope(config, ring);
    const preview = await config.applyPatchEnvelope(envelope, { dryRun: true });
    assert.equal(preview.dryRun, true);
    assert.equal(config.get('features.alpha'), false);
    const result = await config.applyPatchEnvelope(envelope);
    assert.equal(result.ok, true);
    assert.equal(config.get('features.alpha'), true);
    await assert.rejects(() => config.applyPatchEnvelope(envelope), (error) => error.code === 'CONFIG_PATCH_REPLAY');
  } finally {
    await config.close();
    await nonceStore.close();
  }
});

test('audit records form a tamper-evident chain and rollback validates its target', async () => {
  const config = createConfig({ enterprise: {
    historyLimit: 8,
    historyMaxBytes: 1024 * 1024,
    auditLimit: 64,
    auditMaxBytes: 1024 * 1024,
    mutation: { allow: ['features.**'], deny: [] },
    patch: { requireSignature: false, requireBaseHash: false, allowUnsignedLocal: true }
  } });
  try {
    config.loadSnapshot({ features: { value: 1 } });
    const initialVersion = config.version();
    await config.applyPatchEnvelope({ nonce: 'audit-1', operations: [{ op: 'set', path: 'features.value', value: 2 }] }, { local: true });
    const audit = config.audit();
    for (let index = 1; index < audit.length; index += 1) assert.equal(audit[index].previousHash, audit[index - 1].hash);
    const preview = await config.rollback(initialVersion, { dryRun: true });
    assert.equal(preview.dryRun, true);
    const result = await config.rollback(initialVersion);
    assert.equal(result.ok, true);
    assert.equal(config.get('features.value'), 1);
    assert.ok(config.health().history.bytes > 0);
  } finally {
    await config.close();
  }
});

test('production request views require a trusted tenant resolver', async () => {
  const config = createConfig();
  try {
    assert.throws(
      () => config.loadSnapshot({ tenants: { acme: { feature: { enabled: true } } } }, { profile: 'production', lastKnownGood: false }),
      (error) => error.code === 'CONFIG_POLICY_REJECTED'
        && error.details?.errors?.some?.((item) => item.code === 'CONFIG_TENANT_RESOLVER_REQUIRED'),
    );
  } finally {
    await config.close();
  }

  const trusted = createConfig();
  try {
    trusted.loadSnapshot({ tenants: { acme: { feature: { enabled: true } } } }, {
      profile: 'production',
      lastKnownGood: false,
      tenantResolver: (request) => request.authenticatedTenantId
    });
    assert.equal(trusted.forRequest({ authenticatedTenantId: 'acme' }).get('feature.enabled'), true);
  } finally {
    await trusted.close();
  }
});
