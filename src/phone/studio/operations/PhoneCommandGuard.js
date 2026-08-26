'use strict';

import { PhoneLiveDeliveryDeniedError, PhonePolicyDeniedError } from '../errors/PhoneStudioError.js';
import { csv, isE164, normalizePhoneNumber, parseBool, recipientHash } from '../support/index.js';

export class PhoneCommandGuard {
  constructor(options = {}) {
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    this.enabled = parseBool(options.enabled ?? process.env.PHONE_CLI_SEND_ENABLED, false);
    this.liveEnabled = parseBool(options.liveEnabled ?? process.env.PHONE_CLI_LIVE_ENABLED, false);
    this.allowedRecipients = new Set(csv(options.allowedRecipients ?? process.env.PHONE_CLI_ALLOWED_RECIPIENTS).map((value) => normalizePhoneNumber(value)));
    this.allowedPrefixes = csv(options.allowedPrefixes ?? process.env.PHONE_CLI_ALLOWED_PREFIXES);
    this.allowedProviders = new Set(csv(options.allowedProviders ?? process.env.PHONE_CLI_ALLOWED_PROVIDERS));
    this.requireIdempotency = parseBool(options.requireIdempotency ?? process.env.PHONE_CLI_REQUIRE_IDEMPOTENCY, true);
    this.requireReason = parseBool(options.requireReason ?? process.env.PHONE_CLI_REQUIRE_REASON, true);
    this.recipientHashSecret = options.recipientHashSecret || process.env.PHONE_RECIPIENT_HASH_SECRET || '';
  }

  plan(request = {}) {
    const recipients = (Array.isArray(request.to) ? request.to : [request.to])
      .filter(Boolean)
      .map((value) => normalizePhoneNumber(value));
    const descriptors = recipients.map((value) => ({
      masked: mask(value),
      hash: recipientHash(value, this.recipientHashSecret),
    }));
    const errors = [];

    if (!recipients.length) errors.push({ code: 'PHONE_CLI_RECIPIENT_REQUIRED' });
    if (this.allowedRecipients.size === 0 && this.allowedPrefixes.length === 0) {
      errors.push({ code: 'PHONE_CLI_RECIPIENT_ALLOWLIST_REQUIRED' });
    }

    for (let index = 0; index < recipients.length; index += 1) {
      const recipient = recipients[index];
      const descriptor = descriptors[index];
      if (!isE164(recipient)) {
        errors.push({ code: 'PHONE_CLI_RECIPIENT_INVALID', recipient: descriptor });
      }
      if (this.allowedRecipients.size || this.allowedPrefixes.length) {
        const allowed = this.allowedRecipients.has(recipient)
          || this.allowedPrefixes.some((prefix) => recipient.startsWith(prefix));
        if (!allowed) {
          errors.push({ code: 'PHONE_CLI_RECIPIENT_DENIED', recipient: descriptor });
        }
      }
    }

    if (this.allowedProviders.size && !request.provider) {
      errors.push({ code: 'PHONE_CLI_PROVIDER_REQUIRED' });
    } else if (this.allowedProviders.size && !this.allowedProviders.has(request.provider)) {
      errors.push({ code: 'PHONE_CLI_PROVIDER_DENIED', provider: request.provider });
    }
    if (this.requireIdempotency && !request.idempotencyKey) {
      errors.push({ code: 'PHONE_CLI_IDEMPOTENCY_REQUIRED' });
    }
    if (this.requireReason && !request.reason) {
      errors.push({ code: 'PHONE_CLI_REASON_REQUIRED' });
    }

    return {
      ok: errors.length === 0,
      environment: this.environment,
      live: request.live === true,
      recipients: descriptors,
      provider: request.provider || null,
      errors,
    };
  }

  assertLive(request = {}) {
    if (request.live !== true) {
      throw new PhoneLiveDeliveryDeniedError('Live phone delivery requires --live.', {
        code: 'PHONE_CLI_LIVE_FLAG_REQUIRED',
      });
    }
    if (!this.enabled || !this.liveEnabled) {
      throw new PhoneLiveDeliveryDeniedError('Live phone delivery is disabled by configuration.', {
        code: 'PHONE_CLI_LIVE_DISABLED',
      });
    }

    const plan = this.plan(request);
    if (!plan.ok) {
      throw new PhonePolicyDeniedError(policyMessage(plan.errors), {
        code: 'PHONE_CLI_POLICY_DENIED',
        details: plan,
      });
    }
    return plan;
  }
}

function policyMessage(errors = []) {
  const codes = new Set(errors.map((error) => error.code));
  if (codes.has('PHONE_CLI_RECIPIENT_REQUIRED')) {
    return '[PHONE_CLI_RECIPIENT_REQUIRED] Live phone delivery denied: at least one recipient is required.';
  }
  if (codes.has('PHONE_CLI_RECIPIENT_ALLOWLIST_REQUIRED')) {
    return '[PHONE_CLI_RECIPIENT_ALLOWLIST_REQUIRED] Live phone delivery denied: configure at least one allowed recipient or prefix.';
  }
  if (codes.has('PHONE_CLI_RECIPIENT_DENIED')) {
    return '[PHONE_CLI_RECIPIENT_DENIED] Live phone delivery denied: recipient is not in the configured allowlist.';
  }
  if (codes.has('PHONE_CLI_RECIPIENT_INVALID')) {
    return '[PHONE_CLI_RECIPIENT_INVALID] Live phone delivery denied: recipient is not a valid E.164 destination.';
  }
  if (codes.has('PHONE_CLI_PROVIDER_REQUIRED')) {
    return '[PHONE_CLI_PROVIDER_REQUIRED] Live phone delivery denied: an explicit allowlisted provider is required.';
  }
  if (codes.has('PHONE_CLI_PROVIDER_DENIED')) {
    return '[PHONE_CLI_PROVIDER_DENIED] Live phone delivery denied: provider is not in the configured allowlist.';
  }
  if (codes.has('PHONE_CLI_IDEMPOTENCY_REQUIRED')) {
    return '[PHONE_CLI_IDEMPOTENCY_REQUIRED] Live phone delivery denied: an idempotency key is required.';
  }
  if (codes.has('PHONE_CLI_REASON_REQUIRED')) {
    return '[PHONE_CLI_REASON_REQUIRED] Live phone delivery denied: an operational reason is required.';
  }
  return 'Live phone delivery denied by CLI policy.';
}

function mask(value) {
  const digits = String(value).replace(/\D/g, '');
  return `+${digits.slice(0, 1)}••••••${digits.slice(-4)}`;
}

export default PhoneCommandGuard;
