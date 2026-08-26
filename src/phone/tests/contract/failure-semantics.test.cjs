'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { ProviderError } = require('../../src/errors/index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('fallback is attempted in order and alerting occurs only after the whole delivery policy fails', async () => {
  const errorA = new ProviderError('A permanently rejected', { provider: 'a', status: 400, retryable: false });
  const errorB = new ProviderError('B permanently rejected', { provider: 'b', status: 400, retryable: false });
  const a = new RecordingProvider({ name: 'a', failures: [errorA] });
  const b = new RecordingProvider({ name: 'b', failures: [errorB] });
  let alertCount = 0;
  const phone = new Phone(phoneOptions([a, b], {
    alertCallback: () => { alertCount++; throw new Error('pager unavailable'); },
  }));
  try {
    await assert.rejects(
      phone.sendDetailed({ to: '+15551234567', message: 'fail' }),
      (error) => {
        assert.equal(error.code, 'PHONE_ALL_PROVIDERS_FAILED');
        assert.equal(error.attempts.length, 2);
        return true;
      },
    );
    assert.equal(a.calls.length, 1);
    assert.equal(b.calls.length, 1);
    assert.equal(alertCount, 1);
    assert.equal(phone.metrics().totalFailures, 1);
    assert.equal(phone.metrics().fallbacks, 1);
  } finally {
    await phone.close();
  }
});
