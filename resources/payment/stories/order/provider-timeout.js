'use strict';

export default Object.freeze({
  data: {
    amount: 2599,
    currency: 'USD',
    orderId: 'order_demo_1001',
    idempotencyKey: 'order-provider-timeout-1001',
    provider: 'fake',
    customer: {
      id: 'customer_demo',
      name: 'Ada Lovelace',
      email: 'ada@example.test',
    },
    metadata: { story: 'provider-timeout' },
  },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: 'timeout' },
  expected: { status: 'failed', refundedAmount: 0 },
});
