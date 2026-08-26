'use strict';
import { Money } from '../domain/Money.mjs';
import { OperationBuilder } from './OperationBuilder.mjs';

export class RefundBuilder extends OperationBuilder {
  amount(value, currency = this.data?.currency) {
    const money = value instanceof Money ? value : Money.from(value, currency);
    return this.with({ amount: money.toMinorNumber(), currency: money.currency });
  }
  reason(value) { return this.set('reason', String(value)); }
  paymentIntent(value) { return this.set('payment_intent', value); }
  refund(options = {}) { return this.execute(options); }
}
export default RefundBuilder;
