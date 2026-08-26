'use strict';

export default class SendSystemIncidentMessage {
  constructor(app) { this.app = app; }
  async handle(event) {
    const studio = this.app.resolve('phone.studio');
    return await studio.queueNamed('SystemIncidentMessage', { ...(event?.data || {}), to: event?.to, idempotencyKey: event?.idempotencyKey });
  }
}
