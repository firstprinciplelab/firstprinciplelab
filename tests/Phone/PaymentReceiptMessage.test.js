'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import PaymentReceiptMessage from '../../app/Phone/Messages/Transactional/PaymentReceiptMessage.js';
test('PaymentReceiptMessage exposes a transactional receipt contract', async () => {
  const message = new PaymentReceiptMessage({ to: '+12025550198', merchantName: 'Mama Africa VIP', displayAmount: 'USD 49.00', receiptNumber: 'RCPT-1', receiptUrl: 'https://example.test/receipts/RCPT-1', idempotencyKey: 'receipt:test:v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'PaymentReceiptMessage');
  assert.equal(context.category, 'transactional');
  assert.equal(context.policy.requireIdempotency, true);
});
