'use strict';

import { ReceiptDefinition } from '#payment/studio/index.js';

export default class OrderReceipt extends ReceiptDefinition {
  views() {
    return {
      html: 'payment::receipts.order.html',
      markdown: 'payment::receipts.order.markdown',
      text: 'payment::receipts.order.text',
      title: 'payment::receipts.order.title',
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
        method: 'required|object',
        timeline: 'required|array',
        items: 'required|array',
      },
    };
  }
}
