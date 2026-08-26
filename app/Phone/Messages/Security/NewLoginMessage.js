'use strict';

import {
  PhoneMessageDefinition,
  PhoneEnvelope,
  PhoneContent,
  PhoneMessagePolicy,
} from '#phone/studio/index.js';

export default class NewLoginMessage extends PhoneMessageDefinition {
  static category = 'security';
  static channel = 'sms';
  static queued = false;

  envelope() {
    return PhoneEnvelope.create({
      channel: 'sms',
      to: this.data.to,
      from: this.data.from || null,
      provider: this.data.provider || null,
      media: this.data.media || [],
    });
  }

  content() {
    return PhoneContent.create({
      view: 'phone::new-login.sms',
      markdown: 'phone::new-login.sms',
      layout: 'phone::layouts.security',
      data: this.data,
      maxSegments: 3,
    });
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        'user.name': { type: 'string', required: true, max: 120 },
        reference: { type: 'string', nullable: true, max: 120 },
        url: { type: 'url', nullable: true, sensitive: false },
      },
    };
  }

  policy() {
    return PhoneMessagePolicy.create({
      category: 'security',
      maxSegments: 3,
      requireIdempotency: true,
      requireExpiration: true,
    });
  }

  idempotencyKey() { return this.data.idempotencyKey || null; }
  expiresAt() { return this.data.expiresAt || new Date(Date.now() + 10 * 60_000); }
}
