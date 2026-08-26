'use strict';

import {
  PhoneMessageDefinition,
  PhoneEnvelope,
  PhoneContent,
  PhoneMessagePolicy,
} from '#phone/studio/index.js';

export default class OrderReadyMessage extends PhoneMessageDefinition {
  static category = 'notification';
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
      view: 'phone::order-ready.sms',
      markdown: 'phone::order-ready.sms',
      layout: 'phone::layouts.transactional',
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
      category: 'notification',
      maxSegments: 3,
      requireIdempotency: true,
      requireExpiration: false,
    });
  }

  idempotencyKey() { return this.data.idempotencyKey || null; }
}
