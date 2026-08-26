'use strict';

import { array, deepFreeze, normalizeCurrency } from '../support/index.js';

export class PaymentOperationPolicy {
  constructor(input = {}) {
    this.allowedOperations = Object.freeze(array(input.allowedOperations || input.operations || ['charge']).map((value) => String(value).toLowerCase()));
    this.allowedProviders = Object.freeze(array(input.allowedProviders || input.providers).map((value) => String(value).toLowerCase()));
    this.allowedCurrencies = Object.freeze(array(input.allowedCurrencies || input.currencies).map((value) => normalizeCurrency(value)));
    this.minimumAmount = input.minimumAmount == null ? 0 : Number(input.minimumAmount);
    this.maximumAmount = input.maximumAmount == null ? Number.MAX_SAFE_INTEGER : Number(input.maximumAmount);
    this.requiresIdempotency = input.requiresIdempotency !== false;
    this.requiresReason = input.requiresReason === true;
    this.requiresApproval = input.requiresApproval === true;
    this.allowProduction = input.allowProduction === true;
    this.allowRemote = input.allowRemote === true;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof PaymentOperationPolicy ? input : new PaymentOperationPolicy(input); }
  allowsOperation(operation) { return !this.allowedOperations.length || this.allowedOperations.includes(String(operation || '').toLowerCase()); }
  allowsProvider(provider) { return !this.allowedProviders.length || this.allowedProviders.includes(String(provider || '').toLowerCase()); }
  allowsCurrency(currency) { return !this.allowedCurrencies.length || this.allowedCurrencies.includes(normalizeCurrency(currency)); }
  toJSON() {
    return {
      allowedOperations: [...this.allowedOperations], allowedProviders: [...this.allowedProviders], allowedCurrencies: [...this.allowedCurrencies],
      minimumAmount: this.minimumAmount, maximumAmount: this.maximumAmount, requiresIdempotency: this.requiresIdempotency,
      requiresReason: this.requiresReason, requiresApproval: this.requiresApproval, allowProduction: this.allowProduction,
      allowRemote: this.allowRemote, metadata: this.metadata,
    };
  }
}

export default PaymentOperationPolicy;
