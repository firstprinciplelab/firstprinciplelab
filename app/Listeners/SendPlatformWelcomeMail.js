'use strict';

import PlatformWelcomeMail from '../Mail/Transactional/PlatformWelcomeMail.js';

export default class SendPlatformWelcomeMail {
  static event = 'platform-welcome:requested';

  constructor(app) { this.app = app; }

  async handle(payload = {}) {
    const mail = new PlatformWelcomeMail(payload.data || payload, {
      tenant: payload.tenantId || null,
      correlationId: payload.correlationId || null,
    });
    return await this.app.resolve('mail.studio').queue(mail, {
      to: payload.to || payload.user?.email,
      idempotencyKey: payload.idempotencyKey || mail.idempotencyKey(),
    });
  }
}
