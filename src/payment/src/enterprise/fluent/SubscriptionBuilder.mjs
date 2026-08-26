'use strict';
import { OperationBuilder } from './OperationBuilder.mjs';

export class SubscriptionBuilder extends OperationBuilder {
  customer(customerId) { return this.set('customer', customerId); }
  price(priceId, quantity = 1) {
    return this.set('items', [...(this.data?.items || []), { price: priceId, quantity: Number(quantity) || 1 }]);
  }
  trialDays(days) { return this.set('trial_period_days', Number(days)); }
  trialUntil(timestamp) {
    const value = timestamp instanceof Date ? Math.floor(timestamp.getTime() / 1_000) : Number(timestamp);
    return this.set('trial_end', value);
  }
  collectionMethod(value) { return this.set('collection_method', String(value)); }
  create(options = {}) { return this.execute(options); }
  cancel(subscriptionId = this.data?.id, options = {}) {
    return this.scope.manager.execute(
      'subscriptions.cancel',
      this.scope.providerName,
      { subscriptionId },
      { ...this.scope.execution, ...this.execution, ...options, context: this.scope.context },
    );
  }
}
export default SubscriptionBuilder;
