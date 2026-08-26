'use strict';
export default Object.freeze({
  data: { amount: 2599, currency: 'USD', orderId: 'order_demo_many', idempotencyKey: 'order-many-items', provider: 'fake', customer: { id: 'customer_demo', name: 'Ada Lovelace', email: 'ada@example.test' }, lineItems: Array.from({ length: 25 }, (_, index) => ({ name: `Item ${index + 1}`, quantity: 1, amount: 100 })) },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: 'success' },
  expected: { status: 'succeeded' },
});
