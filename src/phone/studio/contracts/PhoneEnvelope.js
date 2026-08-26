'use strict';

import { array, clone, deepFreeze, normalizePhoneNumber } from '../support/index.js';

export class PhoneEnvelope {
  constructor(input = {}) {
    this.channel = String(input.channel || 'sms').toLowerCase();
    this.to = Object.freeze(array(input.to ?? input.recipients).map((value) => normalizePhoneNumber(value, input)).filter(Boolean));
    this.from = input.from == null ? null : normalizePhoneNumber(input.from, input);
    this.provider = input.provider == null ? null : String(input.provider).trim().toLowerCase();
    this.media = Object.freeze(array(input.media ?? input.mediaUrls).map(String).filter(Boolean));
    this.statusCallback = input.statusCallback == null ? null : String(input.statusCallback);
    this.replyTo = input.replyTo == null ? null : normalizePhoneNumber(input.replyTo, input);
    this.tags = Object.freeze(array(input.tags).map(String).filter(Boolean));
    this.metadata = deepFreeze(clone(input.metadata || {}, { circular: 'throw' }));
    Object.freeze(this);
  }

  static create(value = {}) { return value instanceof PhoneEnvelope ? value : new PhoneEnvelope(value); }
  toJSON() {
    return {
      channel: this.channel,
      to: [...this.to],
      from: this.from,
      provider: this.provider,
      media: [...this.media],
      statusCallback: this.statusCallback,
      replyTo: this.replyTo,
      tags: [...this.tags],
      metadata: clone(this.metadata),
    };
  }
}

export default PhoneEnvelope;
