'use strict';

export default class SendProductAnnouncementMessage {
  constructor(app) { this.app = app; }
  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('ProductAnnouncementMessage', { ...(event?.data || {}), to: event?.to, idempotencyKey: event?.idempotencyKey });
  }
}
