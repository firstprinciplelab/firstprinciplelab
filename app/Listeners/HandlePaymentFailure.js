'use strict';

export default class HandlePaymentFailure {
  static event = 'payment:failed';
  constructor(app) { this.app = app; }
  async handle(event = {}) {
    await this.app.resolve('events')?.dispatch?.('notification:payment-failed', {
      transactionId: event.transactionId || event.result?.id || null,
      tenantId: event.tenantId || null,
      correlationId: event.correlationId || null,
    });
    return { handled: true };
  }
}
