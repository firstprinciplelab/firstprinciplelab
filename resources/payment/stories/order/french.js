'use strict';
export default Object.freeze({
  data: { amount: 2599, currency: 'EUR', orderId: 'commande_1001', idempotencyKey: 'commande-fr-1001', provider: 'fake', customer: { id: 'client_demo', name: 'Marie Curie', email: 'marie@example.test' } },
  context: { locale: 'fr', tenantId: 'demo' },
  fake: { outcome: 'success' },
  expected: { status: 'succeeded' },
});
