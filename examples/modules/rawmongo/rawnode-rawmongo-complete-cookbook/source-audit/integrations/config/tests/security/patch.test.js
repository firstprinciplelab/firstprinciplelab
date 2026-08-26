'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';

function nonceStore() {
  const seen = new Set();
  return { async claim(nonce) { if (seen.has(nonce)) return false; seen.add(nonce); return true; } };
}

test('signed patch envelope supports dry-run, atomic commit, sequence and replay protection', async () => {
  const key = 'a-very-long-test-hmac-key-with-32-bytes-minimum';
  const config = createConfig({ enterprise: {
    env: 'testing', application: 'rawnode-test', nonceStore: nonceStore(),
    patch: { hmacKey: key, requireSignature: true, requireNonce: true, requireBaseHash: true, requireSequence: true, application: 'rawnode-test' },
  } });
  try {
    config.loadSnapshot({ feature: { enabled: false } }, { allowSet: true, env: 'testing' });
    const envelope = {
      schemaVersion: 2, nonce: 'nonce-1', sequence: 1, environment: 'testing', application: 'rawnode-test',
      baseVersion: config.version(), baseHash: config.hash(), actor: 'test', reason: 'contract',
      operations: [{ op: 'set', path: 'feature.enabled', value: true }],
    };
    envelope.signature = config.signPatchEnvelope(envelope, { hmacKey: key });
    const verified = config.verifyPatchEnvelope(envelope, { hmacKey: key, requireSignature: true });
    assert.equal(verified.ok, true);
    const dry = await config.applyPatchEnvelope(envelope, { dryRun: true });
    assert.equal(dry.ok, true);
    assert.equal(dry.dryRun, true);
    assert.equal(config.get('feature.enabled'), false);
    const applied = await config.applyPatchEnvelope(envelope);
    assert.equal(applied.ok, true);
    assert.equal(config.get('feature.enabled'), true);
    await assert.rejects(() => config.applyPatchEnvelope(envelope), (error) => error?.code === 'CONFIG_PATCH_REPLAY');
  } finally { await config.close(); }
});
