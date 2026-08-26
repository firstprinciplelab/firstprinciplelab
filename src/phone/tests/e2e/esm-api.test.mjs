'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import Phone, { FakeProvider, PhoneFake, ProviderRegistry } from '../../index.mjs';

test('native ESM API supports fluent delivery and isolates post-accept hook failures', async () => {
  const primary = new FakeProvider({ name: 'primary' });
  const fallback = new FakeProvider({ name: 'fallback' });
  const phone = new Phone({
    profile: 'v1',
    defaultProvider: 'primary',
    fallbackProviders: ['fallback'],
    providers: { primary: {}, fallback: {} },
    customProviders: { primary, fallback },
    retryOptions: { attempts: 1, delay: 0 },
    metricsUpdateCallback: () => { throw new Error('metrics offline'); },
    logger: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
  });
  try {
    const raw = await phone.to('+15551234567').text('ESM fluent').idempotent('esm:1').send();
    assert.ok(raw.raw?.id);
    assert.equal(primary.sent.length, 1);
    assert.equal(fallback.sent.length, 0);
  } finally {
    await phone.close();
  }
  assert.equal(typeof ProviderRegistry, 'function');
  assert.equal(typeof PhoneFake, 'function');
});
