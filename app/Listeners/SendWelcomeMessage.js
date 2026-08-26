'use strict';

export default class SendWelcomeMessage {
  constructor(app) { this.app = app; }
  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('WelcomeMessage', { ...(event?.data || {}), to: event?.to, idempotencyKey: event?.idempotencyKey });
  }
}
