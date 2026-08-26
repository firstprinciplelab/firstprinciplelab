'use strict';

export default class SendNewLoginMessage {
  constructor(app) { this.app = app; }
  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('NewLoginMessage', { ...(event?.data || {}), to: event?.to, idempotencyKey: event?.idempotencyKey });
  }
}
