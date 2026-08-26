'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FakePaymentProvider,
  IdempotencyConflictError,
  IdempotencyRequiredError,
  PaymentManager,
} from '../../index.mjs';

test('concurrent duplicate requests create one provider-side business effect', async () => {
  const provider = new FakePaymentProvider({ defaultScenario: { type: 'success', delayMs: 25 } });
  const payment = PaymentManager.fake({ provider });
  try {
    const operation = () => payment.execute('payments.create', { amount: 2_000, currency: 'USD' }, {
      provider: 'fake',
      idempotencyKey: 'order-concurrent-1',
    });
    const [first, second, third] = await Promise.all([operation(), operation(), operation()]);
    assert.equal(provider.calls.length, 1);
    assert.equal(first.id, second.id);
    assert.equal(second.id, third.id);
    assert.equal([first, second, third].filter((result) => result.idempotencyReplayed).length, 2);
  } finally {
    await payment.close({ force: true });
  }
});

test('reusing an idempotency key for different request data is rejected', async () => {
  const payment = PaymentManager.fake();
  try {
    await payment.execute('payments.create', { amount: 100, currency: 'USD' }, {
      provider: 'fake',
      idempotencyKey: 'order-conflict-1',
    });
    await assert.rejects(
      payment.execute('payments.create', { amount: 101, currency: 'USD' }, {
        provider: 'fake',
        idempotencyKey: 'order-conflict-1',
      }),
      (error) => error instanceof IdempotencyConflictError && error.code === 'PAYMENT_IDEMPOTENCY_CONFLICT',
    );
  } finally {
    await payment.close({ force: true });
  }
});

test('enterprise profile requires idempotency on financial writes', async () => {
  const payment = PaymentManager.fake({ profile: 'enterprise' });
  try {
    await assert.rejects(
      payment.execute('payments.create', { amount: 100, currency: 'USD' }, { provider: 'fake' }),
      (error) => error instanceof IdempotencyRequiredError,
    );
  } finally {
    await payment.close({ force: true });
  }
});

test('legacy raw-result replay returns the same provider-native payload', async () => {
  const provider = new FakePaymentProvider();
  const payment = PaymentManager.fake({ provider });
  try {
    const payload = { amount: 777, currency: 'USD' };
    const first = await payment.processPayment('fake', payload, { idempotencyKey: 'raw-replay-1' });
    const second = await payment.processPayment('fake', payload, { idempotencyKey: 'raw-replay-1' });
    assert.deepEqual(second, first);
    assert.equal(provider.calls.length, 1);
  } finally {
    await payment.close({ force: true, flushOutbox: false });
  }
});
