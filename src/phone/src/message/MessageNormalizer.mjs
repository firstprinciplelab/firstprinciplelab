'use strict';

import { createId } from '../support/utilities.mjs';
import { PhoneValidationError } from '../errors/index.mjs';
import { PhoneMessage } from './PhoneMessage.mjs';
import { countSegments } from './SegmentCounter.mjs';
import { PhoneNumberValidator } from '../security/PhoneNumberValidator.mjs';
import { MediaUrlPolicy } from '../security/MediaUrlPolicy.mjs';
import { PayloadLimits } from '../security/PayloadLimits.mjs';

export class MessageNormalizer {
  constructor(options = {}) {
    this.strict = options.strict === true;
    this.phoneNumbers = options.phoneNumbers || new PhoneNumberValidator({ ...(options.phoneNumbers || {}), strict: this.strict });
    this.media = options.media || new MediaUrlPolicy(options.mediaPolicy || {});
    this.limits = options.limits instanceof PayloadLimits ? options.limits : new PayloadLimits(options.limits || {});
  }

  normalize(input = {}) {
    if (!input || typeof input !== 'object') throw new PhoneValidationError('Phone message must be an object');
    const rawRecipients = Array.isArray(input.to) ? input.to : [input.to];
    if (!rawRecipients.length || rawRecipients[0] == null) throw new PhoneValidationError('Phone message requires a destination', { code: 'PHONE_DESTINATION_REQUIRED' });
    const recipients = rawRecipients.map((value) => this.phoneNumbers.normalize(value, { strict: this.strict }));
    const body = String(input.message ?? input.body ?? '');
    if (!body.trim()) throw new PhoneValidationError('Phone message body is required', { code: 'PHONE_BODY_REQUIRED' });
    const segment = countSegments(body, input.isUnicode ? 'ucs-2' : input.encoding);
    const mediaUrls = this.media.validate(input.mediaUrls || input.media || []);
    const scheduleValue = input.scheduleTime ?? input.scheduleAt ?? null;
    const scheduleTime = scheduleValue == null ? null : scheduleValue instanceof Date ? scheduleValue : new Date(Number.isFinite(Number(scheduleValue)) ? Number(scheduleValue) : scheduleValue);
    if (scheduleTime && Number.isNaN(scheduleTime.getTime())) throw new PhoneValidationError('scheduleTime is invalid', { code: 'PHONE_SCHEDULE_INVALID' });
    const expiresValue = input.expiresAt ?? input.validUntil ?? null;
    const expiresAt = expiresValue == null ? null : expiresValue instanceof Date ? expiresValue : new Date(expiresValue);
    if (expiresAt && Number.isNaN(expiresAt.getTime())) throw new PhoneValidationError('expiresAt is invalid', { code: 'PHONE_EXPIRY_INVALID' });

    const message = new PhoneMessage({
      id: input.id || createId('msg'),
      to: recipients.length === 1 ? recipients[0] : Object.freeze(recipients),
      from: input.from ? this.phoneNumbers.normalize(input.from, { strict: false }) : null,
      body,
      mediaUrls,
      encoding: segment.encoding,
      segments: segment.segments,
      units: segment.units,
      provider: input.provider ? String(input.provider).toLowerCase() : null,
      fallbackProviders: (input.fallbackProviders || []).map((name) => String(name).toLowerCase()),
      callbackUrl: input.callbackUrl || input.statusCallback || null,
      idempotencyKey: input.idempotencyKey || null,
      clientReference: input.clientReference || input.reference || null,
      tenantId: input.tenantId || null,
      userId: input.userId || null,
      locale: input.locale || null,
      template: input.template || null,
      priority: input.priority || 0,
      scheduleTime,
      expiresAt,
      tags: input.tags || [],
      metadata: input.metadata || {},
      providerOptions: input.providerOptions || {},
      createdAt: input.createdAt || new Date(),
    });
    this.limits.assert(message);
    return message;
  }
}

export default MessageNormalizer;
