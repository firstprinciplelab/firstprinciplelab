'use strict';

export default class SendOrderReadyMessage {
  constructor(app) { this.app = app; }
  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('OrderReadyMessage', { ...(event?.data || {}), to: event?.to, idempotencyKey: event?.idempotencyKey });
  }
}
