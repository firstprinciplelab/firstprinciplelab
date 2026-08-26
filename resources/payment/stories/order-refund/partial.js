'use strict';
export default Object.freeze({
  data: { transactionId: 'txn_demo_1001', amount: 500, currency: 'USD', provider: 'fake', idempotencyKey: 'refund-txn-demo-1001-v1', metadata: { reason: 'customer_request' } },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: 'success' },
  expected: { status: 'succeeded', refundedAmount: 500 },
});
