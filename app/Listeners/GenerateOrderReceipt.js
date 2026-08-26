'use strict';

export default class GenerateOrderReceipt {
  static event = 'payment:succeeded';

  constructor(app) { this.app = app; }

  async handle(event = {}) {
    return await this.app.resolve('payment.studio').createReceipt(
      event.result || event.payment || event,
      {
        definition: 'OrderReceipt',
        tenantId: event.tenantId,
        correlationId: event.correlationId,
      },
    );
  }
}
