'use strict';

import { clone, csv, deepFreeze, parseBool } from '../support/index.js';

export class PhoneMessagePolicy {
  constructor(input = {}) {
    this.category = String(input.category || 'transactional').toLowerCase();
    this.requiresConsent = parseBool(input.requiresConsent, this.category === 'marketing');
    this.requiresOptOut = parseBool(input.requiresOptOut, this.category === 'marketing');
    this.checkSuppression = parseBool(input.checkSuppression, true);
    this.checkQuietHours = parseBool(input.checkQuietHours, this.category !== 'verification' && this.category !== 'security');
    this.checkDestination = parseBool(input.checkDestination, true);
    this.checkTenantQuota = parseBool(input.checkTenantQuota, true);
    this.maxSegments = optionalInteger(input.maxSegments);
    this.allowedChannels = Object.freeze(csv(input.allowedChannels, ['sms', 'mms']).map((value) => value.toLowerCase()));
    this.allowedProviders = Object.freeze(csv(input.allowedProviders));
    this.allowedEnvironments = Object.freeze(csv(input.allowedEnvironments));
    this.requireIdempotency = parseBool(input.requireIdempotency, true);
    this.requireExpiration = parseBool(input.requireExpiration, this.category === 'verification' || this.category === 'security');
    this.allowLinks = parseBool(input.allowLinks, this.category !== 'verification');
    this.requireHttps = parseBool(input.requireHttps, true);
    this.metadata = deepFreeze(clone(input.metadata || {}, { circular: 'throw' }));
    Object.freeze(this);
  }

  static create(value = {}) { return value instanceof PhoneMessagePolicy ? value : new PhoneMessagePolicy(value); }
  toJSON() { return clone(this); }
}

function optionalInteger(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

export default PhoneMessagePolicy;
