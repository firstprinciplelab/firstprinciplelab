
'use strict';

import { PhoneValidationError } from '../errors/PhoneError.mjs';
import { PhoneMessage } from './PhoneMessage.mjs';
import { SegmentCounter } from './SegmentCounter.mjs';

export class MessageNormalizer {
  constructor(options = {}) {
    this.phoneValidator = options.phoneValidator;
    this.profile = options.profile || { strictValidation: false, normalizePhoneNumbers: false };
    this.limits = {
      maxBodyBytes: Number(options.limits?.maxBodyBytes || 64 * 1024),
      maxSegments: Number(options.limits?.maxSegments || 20),
      maxRecipients: Number(options.limits?.maxRecipients || 1000),
      maxMediaUrls: Number(options.limits?.maxMediaUrls || 10),
    };
  }

  normalize(input = {}) {
    if (input instanceof PhoneMessage) return input;
    if (!input || typeof input !== 'object') throw new PhoneValidationError('Phone message must be an object');
    const rawRecipients = Array.isArray(input.to) ? input.to : [input.to];
    if (!rawRecipients[0]) throw new PhoneValidationError('Phone message requires a recipient');
    if (rawRecipients.length > this.limits.maxRecipients) throw new PhoneValidationError(`Phone message exceeds ${this.limits.maxRecipients} recipients`);
    const body = String(input.body ?? input.message ?? input.text ?? '');
    if (!body.trim()) throw new PhoneValidationError('Phone message body is required');
    const bodyBytes = Buffer.byteLength(body);
    if (bodyBytes > this.limits.maxBodyBytes) throw new PhoneValidationError(`Phone message body exceeds ${this.limits.maxBodyBytes} bytes`);
    const segment = SegmentCounter.count(body);
    if (segment.segments > this.limits.maxSegments) throw new PhoneValidationError(`Phone message exceeds ${this.limits.maxSegments} segments`);
    const mediaUrls = input.mediaUrls || input.media || [];
    const media = Array.isArray(mediaUrls) ? mediaUrls : [mediaUrls];
    if (media.filter(Boolean).length > this.limits.maxMediaUrls) throw new PhoneValidationError(`Phone message exceeds ${this.limits.maxMediaUrls} media URLs`);
    const recipients = rawRecipients.map((recipient) => this.profile.normalizePhoneNumbers
      ? this.phoneValidator.normalize(recipient, { strict: this.profile.strictValidation })
      : this.phoneValidator.legacy(recipient));
    return new PhoneMessage({ ...input, to: recipients, body, mediaUrls: media.filter(Boolean), isUnicode: input.isUnicode ?? segment.unicode, encoding: segment.encoding, segments: segment.segments });
  }
}

export default MessageNormalizer;
