'use strict';

import { ReceiptDefinition } from '#payment/studio/index.js';

export default class RefundReceipt extends ReceiptDefinition {
  views() {
    return {
      html: 'payment::receipts.refund.html',
      markdown: 'payment::receipts.refund.markdown',
      text: 'payment::receipts.refund.text',
      title: 'payment::receipts.refund.title',
      layout: 'payment::layouts.receipt',
    };
  }
  variables() {
    return {
      unknown: 'allow',
      variables: {
        receipt: 'required|object',
        display: 'required|object',
        merchant: 'required|object',
        customer: 'required|object',
        timeline: 'required|array',
      },
    };
  }
}
