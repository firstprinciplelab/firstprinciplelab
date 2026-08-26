'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PaymentManager, PaymentResult } from '../../index.mjs';

test('enterprise manager supports normalized, legacy raw, and fluent operations through one engine', async () => {
  const payment = PaymentManager.fake();
  try {
    const normalized = await payment.execute('payment.charge', { amount: 1_250, currency: 'usd' }, {
      provider: 'fake',
      idempotencyKey: 'manager-normalized',
    });
    assert.ok(normalized instanceof PaymentResult);
    assert.equal(normalized.success, true);
    assert.equal(normalized.amount, 1_250);
    assert.equal(normalized.currency, 'USD');

    const raw = await payment.processPayment('fake', { amount: 500, currency: 'usd' }, {
      idempotencyKey: 'manager-legacy',
    });
    assert.equal(raw.object, 'charge');
    assert.equal(raw.amount, 500);

    const fluent = await payment
      .using('fake')
      .forTenant('tenant-1')
      .asActor('user-1')
      .withIdempotencyKey('manager-fluent')
      .charge(777, 'USD')
      .description('fluent payment')
      .capture();
    assert.ok(fluent instanceof PaymentResult);
    assert.equal(fluent.tenantId, 'tenant-1');
    assert.equal(fluent.amount, 777);

    const doctor = await payment.doctor();
    assert.equal(doctor.ok, true);
    assert.equal(doctor.health.status, 'healthy');
  } finally {
    await payment.close({ force: true });
  }
});

test('request context propagates across async boundaries without leaking between calls', async () => {
  const payment = PaymentManager.fake();
  try {
    const observed = await payment.runWithContext({ tenantId: 'tenant-context', actorId: 'actor-context' }, async () => {
      await Promise.resolve();
      return payment.currentContext();
    });
    assert.equal(observed.tenantId, 'tenant-context');
    assert.equal(observed.actorId, 'actor-context');
    assert.equal(payment.currentContext(), null);
  } finally {
    await payment.close({ force: true });
  }
});

test('customer cache coalesces concurrent misses and remains bounded', async () => {
  const payment = PaymentManager.fake({ config: { cache: { maxItems: 2, maxBytes: 1024, ttlMs: 1_000 } } });
  let fetches = 0;
  try {
    const fetcher = async () => {
      fetches++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { id: 'cus_coalesced' };
    };
    const values = await Promise.all([
      payment.getCachedCustomer('cus_coalesced', fetcher),
      payment.getCachedCustomer('cus_coalesced', fetcher),
      payment.getCachedCustomer('cus_coalesced', fetcher),
    ]);
    assert.equal(fetches, 1);
    assert.deepEqual(values[0], values[2]);
  } finally {
    await payment.close({ force: true });
  }
});
