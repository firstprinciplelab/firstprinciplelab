'use strict';

import { PaymentDefinition, PaymentOperationPolicy } from '#payment/studio/index.js';

export default class PartialOrderRefund extends PaymentDefinition {
  operation() { return 'refund'; }
  money() { return { amount: this.data.amount, currency: this.data.currency || 'USD' }; }
  provider() { return this.data.provider || null; }
  idempotencyKey() { return this.data.idempotencyKey || null; }
  receipt() { return 'RefundReceipt'; }
  policy() { return 'RefundPolicy'; }
  payload() {
    return {
      transactionId: this.data.transactionId,
      amount: this.data.amount,
      currency: this.data.currency || 'USD',
      metadata: this.data.metadata || {},
    };
  }
  variables() {
    return {
      unknown: 'error',
      variables: {
        transactionId: 'required|string',
        amount: 'required|integer',
        currency: 'required|currency',
        provider: 'required|string',
        idempotencyKey: 'required|string|sensitive',
        metadata: { type: 'object', nullable: true },
      },
    };
  }
  operationPolicy() {
    return PaymentOperationPolicy.create({
      operations: ['refund'],
      requiresIdempotency: true,
      requiresReason: true,
      requiresApproval: true,
      allowProduction: true,
    });
  }
}
