'use strict';

import { PhoneMessageDefinition, PhoneEnvelope, PhoneContent, PhoneMessagePolicy } from '#phone/studio/index.js';

export default class PaymentReceiptMessage extends PhoneMessageDefinition {
  static category = 'transactional';
  static queued = true;
  envelope() { return PhoneEnvelope.create({ channel: 'sms', to: this.data.to, provider: this.data.provider || null }); }
  content() { return PhoneContent.create({ view: 'phone::payment-receipt.sms', layout: 'phone::layouts.transactional', data: this.data, maxSegments: 2 }); }
  variables() {
    return {
      unknown: 'allow',
      variables: {
        merchantName: 'required|string',
        receiptNumber: 'required|string',
        displayAmount: 'required|string',
        receiptUrl: 'required|url',
      },
    };
  }
  policy() { return PhoneMessagePolicy.create({ category: 'transactional', maxSegments: 2, requireIdempotency: true }); }
  idempotencyKey() { return this.data.idempotencyKey || null; }
}
