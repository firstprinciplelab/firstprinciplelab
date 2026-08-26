'use strict';
export default Object.freeze({
  data: { amount: 2599, currency: 'USD', orderId: 'order_demo_1002', idempotencyKey: 'order-action-required-1002', provider: 'fake', customer: { id: 'customer_demo', name: 'Ada Lovelace', email: 'ada@example.test' } },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: 'action_required' },
  expected: { status: 'requires_action' },
});
