'use strict';
import { OperationBuilder } from './OperationBuilder.mjs';

export class ChargeBuilder extends OperationBuilder {
  customer(customerId) { return this.set('customer', customerId); }
  paymentMethod(paymentMethodId) { return this.set('payment_method', paymentMethodId); }
  source(source) { return this.set('source', source); }
  destination(accountId) { return this.set('destination', accountId); }
  applicationFee(amountMinor) { return this.set('application_fee_amount', Number(amountMinor)); }
  statementDescriptor(value) { return this.set('statement_descriptor', String(value)); }
  receiptEmail(value) { return this.set('receipt_email', String(value)); }
  offSession(enabled = true) { return this.set('off_session', enabled === true); }
  confirm(enabled = true) { return this.set('confirm', enabled === true); }
  capture(options = {}) { return this.with({ capture: true }).execute(options); }
  authorize(options = {}) { return this.clone({ operation: 'payments.authorize', data: { ...this.data, capture: false } }).execute(options); }
}
export default ChargeBuilder;
