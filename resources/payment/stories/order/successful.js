'use strict';

export default Object.freeze({
  data: {
    amount: 2599,
    currency: 'USD',
    orderId: 'order_demo_1001',
    idempotencyKey: 'order-successful-1001',
    provider: 'fake',
    customer: {
      id: 'customer_demo',
      name: 'Ada Lovelace',
      email: 'ada@example.test',
    },
    metadata: { story: 'successful' },
  },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: 'success' },
  expected: { status: 'succeeded', refundedAmount: 0 },
});
