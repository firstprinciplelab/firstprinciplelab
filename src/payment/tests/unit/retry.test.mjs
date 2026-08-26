'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { FakePaymentProvider, PaymentManager } from '../../index.mjs';

test('unsafe write without an idempotency key is not retried', async () => {
  const provider = new FakePaymentProvider().pushScenario({ type: 'network', ambiguous: true }).pushScenario('success');
  const payment = PaymentManager.fake({ provider, config: { retries: { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 2, jitter: 0 } } });
  try {
    await assert.rejects(
      payment.execute('payments.create', { amount: 100, currency: 'USD' }, { provider: 'fake' }),
      /Fake connection reset/,
    );
    assert.equal(provider.calls.length, 1);
  } finally {
    await payment.close({ force: true });
  }
});

test('idempotent write safely retries a recoverable ambiguous network failure', async () => {
  const provider = new FakePaymentProvider().pushScenario({ type: 'network', ambiguous: true }).pushScenario('success');
  const payment = PaymentManager.fake({ provider, config: { retries: { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 2, jitter: 0 } } });
  try {
    const result = await payment.execute('payments.create', { amount: 100, currency: 'USD' }, {
      provider: 'fake',
      idempotencyKey: 'retry-safe-1',
    });
    assert.equal(result.success, true);
    assert.equal(result.attempts, 2);
    assert.equal(provider.calls.length, 2);
  } finally {
    await payment.close({ force: true });
  }
});

test('provider declines are never retried', async () => {
  const provider = new FakePaymentProvider().pushScenario('decline').pushScenario('success');
  const payment = PaymentManager.fake({ provider, config: { retries: { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 2, jitter: 0 } } });
  try {
    await assert.rejects(
      payment.execute('payments.create', { amount: 100, currency: 'USD' }, {
        provider: 'fake',
        idempotencyKey: 'decline-1',
      }),
      (error) => error.declineCode === 'generic_decline' && error.retryable === false,
    );
    assert.equal(provider.calls.length, 1);
  } finally {
    await payment.close({ force: true });
  }
});
