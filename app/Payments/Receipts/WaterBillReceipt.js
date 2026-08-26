'use strict';

import { ReceiptDefinition } from '#payment/studio/index.js';

export default class WaterBillReceipt extends ReceiptDefinition {
  views() {
    return {
      html: 'payment::receipts.water-bill.html',
      markdown: 'payment::receipts.water-bill.markdown',
      text: 'payment::receipts.water-bill.text',
      title: 'payment::receipts.water-bill.title',
    };
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        receipt: 'required|object',
        display: 'required|object',
      },
    };
  }
}
