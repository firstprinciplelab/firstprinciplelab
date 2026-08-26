'use strict';

import { PaymentDefinition, PaymentOperationPolicy } from '#payment/studio/index.js';

export default class OrderPayment extends PaymentDefinition {
  operation() { return 'charge'; }

  money() {
    return {
      amount: this.data.amount,
      currency: this.data.currency || 'USD',
    };
  }

  customer() { return this.data.customer || null; }
  provider() { return this.data.provider || null; }
  idempotencyKey() { return this.data.idempotencyKey || null; }
  receipt() { return 'OrderReceipt'; }
  policy() { return 'OrderPaymentPolicy'; }

  metadata() {
    return {
      orderId: this.data.orderId || null,
      ...(this.data.metadata || {}),
    };
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        amount: 'required|integer',
        currency: 'required|currency',
        customer: { type: 'object', nullable: true },
        orderId: { type: 'string', nullable: true, max: 200 },
        metadata: { type: 'object', nullable: true },
      },
    };
  }

  operationPolicy() {
    return PaymentOperationPolicy.create({
      operations: ['charge'],
      requiresIdempotency: true,
      allowProduction: false,
    });
  }
}
