'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('concurrent requests sharing an idempotency key produce one provider delivery', async () => {
  const provider = new RecordingProvider({ name: 'primary', delayMs: 20 });
  const phone = new Phone(phoneOptions(provider));
  try {
    const sends = Array.from({ length: 20 }, () => phone.sendDetailed({
      to: '+15551234567',
      message: 'one logical message',
      idempotencyKey: 'order:42:receipt',
    }));
    const results = await Promise.all(sends);
    assert.equal(provider.calls.length, 1);
    assert.ok(results.every((result) => result.providerMessageId === results[0].providerMessageId));
    assert.ok(phone.metrics().idempotencyHits >= 19);
  } finally {
    await phone.close();
  }
});
