'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { ProviderError, AmbiguousDeliveryError } = require('../../src/errors/index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('transient provider errors are retried with bounded policy', async () => {
  const provider = new RecordingProvider({
    name: 'primary',
    failures: [
      new ProviderError('temporary', { provider: 'primary', status: 503, retryable: true }),
      new ProviderError('temporary', { provider: 'primary', status: 503, retryable: true }),
    ],
  });
  const phone = new Phone(phoneOptions(provider, {
    retryOptions: { attempts: 3, delay: 0, maxDelayMs: 0, jitter: 0 },
  }));
  try {
    const result = await phone.sendDetailed({ to: '+15551234567', message: 'retry' });
    assert.equal(result.provider, 'primary');
    assert.equal(provider.calls.length, 3);
    assert.equal(phone.metrics().retries, 2);
  } finally {
    await phone.close();
  }
});

test('ambiguous errors are not retried without provider idempotency and explicit opt-in', async () => {
  const provider = new RecordingProvider({
    name: 'primary',
    capabilities: ['sms'],
    failures: [new AmbiguousDeliveryError('connection lost after write', { provider: 'primary' })],
  });
  const phone = new Phone(phoneOptions(provider, {
    retryOptions: { attempts: 3, delay: 0, maxDelayMs: 0 },
  }));
  try {
    await assert.rejects(phone.sendDetailed({ to: '+15551234567', message: 'ambiguous' }), /All providers failed/);
    assert.equal(provider.calls.length, 1);
    assert.equal(phone.metrics().ambiguous, 1);
  } finally {
    await phone.close();
  }
});
