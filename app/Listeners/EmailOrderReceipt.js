'use strict';

export default class EmailOrderReceipt {
  static event = 'payment:receipt:created';

  constructor(app) { this.app = app; }

  async handle(event = {}) {
    if (!event.to) return { ok: false, skipped: true, reason: 'recipient_missing' };
    return await this.app.resolve('payment.studio').deliverReceipt(event.receiptId, {
      to: event.to,
      correlationId: event.correlationId,
    });
  }
}
