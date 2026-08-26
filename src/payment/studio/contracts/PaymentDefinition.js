'use strict';

import PaymentVariableContract from './PaymentVariableContract.js';
import { clone, deepMerge, kebab } from '../support/index.js';

export class PaymentDefinition {
  constructor(data = {}, context = {}) {
    this.data = Object.freeze(clone(data, { circular: 'throw' }));
    this.context = Object.freeze(clone(context, { circular: 'throw' }));
    this.__rawnodePaymentDefinition = true;
  }
  name() { return this.constructor.paymentName || this.constructor.name; }
  slug() { return kebab(this.name().replace(/Payment$/, '')); }
  operation() { return 'charge'; }
  money() { return { amount: this.data.amount ?? 0, currency: this.data.currency ?? 'USD' }; }
  customer() { return this.data.customer || null; }
  provider() { return this.data.provider || null; }
  metadata() { return this.data.metadata || {}; }
  idempotencyKey() { return this.data.idempotencyKey || null; }
  receipt() { return null; }
  policy() { return null; }
  operationPolicy() { return null; }
  tenant() { return this.context.tenantId || this.context.tenant || this.data.tenantId || null; }
  expiresAt() { return this.data.expiresAt || null; }
  tags() { return []; }
  variables() { return new PaymentVariableContract({}, { unknown: 'allow' }); }
  payload() { return { ...this.data }; }
  async resolveContext(overrides = {}) {
    return deepMerge({}, this.context, overrides, {
      name: this.name(), slug: this.slug(), operation: await this.operation(), money: await this.money(),
      customer: await this.customer(), provider: await this.provider(), metadata: await this.metadata(),
      idempotencyKey: await this.idempotencyKey(), receipt: await this.receipt(), policy: await this.policy(), operationPolicy: await this.operationPolicy(),
      tenantId: await this.tenant(), expiresAt: await this.expiresAt(), tags: await this.tags(), variables: await this.variables(), payload: await this.payload(),
    });
  }
}
export default PaymentDefinition;
