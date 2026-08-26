'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { ProviderError } = require('../../src/errors/index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('end-to-end delivery covers retry, fallback, idempotency, receipt progression, metrics, and health', async () => {
  const primary = new RecordingProvider({
    name: 'primary',
    failures: [new ProviderError('temporary outage', { provider: 'primary', status: 503, retryable: true })],
  });
  const backup = new RecordingProvider({ name: 'backup' });
  const phone = new Phone(phoneOptions([primary, backup], {
    retryOptions: { attempts: 1, delay: 0, maxDelayMs: 0 },
  }));
  try {
    const result = await phone.sendDetailed({
      to: '+15551234567',
      message: 'enterprise flow',
      idempotencyKey: 'e2e:1',
    });
    assert.equal(result.provider, 'backup');
    assert.equal(primary.calls.length, 1);
    assert.equal(backup.calls.length, 1);

    const cached = await phone.sendDetailed({
      to: '+15551234567',
      message: 'enterprise flow',
      idempotencyKey: 'e2e:1',
    });
    assert.equal(cached.providerMessageId, result.providerMessageId);
    assert.equal(backup.calls.length, 1);

    const receipt = await phone.processVerifiedReceipt('custom', {
      eventId: 'receipt-e2e-1',
      providerMessageId: result.providerMessageId,
      status: 'delivered',
    });
    assert.equal(receipt.transition.state.status, 'delivered');

    const metrics = phone.metrics();
    assert.equal(metrics.totalSends, 2);
    assert.equal(metrics.totalSuccesses, 1);
    assert.equal(metrics.fallbacks, 1);
    assert.equal(metrics.delivered, 1);
    assert.ok(phone.prometheus().includes('rawnode_phone_total_successes'));

    const health = await phone.health();
    assert.equal(health.configuredDefault, true);
    assert.ok(health.providers.primary);
    assert.ok(health.providers.backup);
  } finally {
    await phone.close();
  }
});
