'use strict';

export default class NotifyPaymentDispute {
  static event = 'payment:dispute-opened';
  constructor(app) { this.app = app; }
  async handle(event = {}) {
    return await this.app.resolve('events')?.dispatch?.('operations:payment-dispute', {
      disputeId: event.disputeId || null,
      transactionId: event.transactionId || null,
      tenantId: event.tenantId || null,
    });
  }
}
