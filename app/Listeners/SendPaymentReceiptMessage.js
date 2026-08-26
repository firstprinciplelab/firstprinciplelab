'use strict';
export default class SendPaymentReceiptMessage {
  static event = 'receipt:created';
  constructor(app) { this.app = app; }
  async handle(event) {
    return await this.app.resolve('phone.studio').queueNamed('PaymentReceiptMessage', {
      data: event.data,
      idempotencyKey: `receipt:${event.data.receiptNumber}:v1`,
    });
  }
}
