'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import OrderPayment from '../../app/Payments/Charges/OrderPayment.js';

test('OrderPayment exposes deterministic payment intent', async () => {
  const payment = new OrderPayment({
    amount: 2599,
    currency: 'USD',
    idempotencyKey: 'test-1',
  });
  const context = await payment.resolveContext();
  assert.equal(context.operation, 'charge');
  assert.equal(context.money.amount, 2599);
});
