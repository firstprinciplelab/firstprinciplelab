'use strict';

import {
  PhoneMessageDefinition,
  PhoneEnvelope,
  PhoneContent,
  PhoneMessagePolicy,
} from '#phone/studio/index.js';

export default class LoginCodeMessage extends PhoneMessageDefinition {
  static category = 'verification';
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
      view: 'phone::login-code.sms',
      layout: 'phone::layouts.verification',
      data: this.data,
      maxSegments: 1,
    });
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        'user.name': { type: 'string', required: true, max: 120 },
        verificationCode: 'required|string|sensitive',
        expiresInMinutes: { type: 'number', nullable: true, min: 1, max: 60, default: 10 },
      },
    };
  }

  policy() {
    return PhoneMessagePolicy.create({
      category: 'verification',
      maxSegments: 1,
      requireIdempotency: true,
      requireExpiration: true,
    });
  }

  idempotencyKey() { return this.data.idempotencyKey || null; }
  expiresAt() { return this.data.expiresAt || new Date(Date.now() + 10 * 60_000); }
}
