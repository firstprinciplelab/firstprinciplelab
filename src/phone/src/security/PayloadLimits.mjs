'use strict';

import { PhoneValidationError } from '../errors/index.mjs';
import { byteLength } from '../support/utilities.mjs';

export class PayloadLimits {
  constructor(options = {}) {
    this.maxMessageBytes = Math.max(1, Number(options.maxMessageBytes) || 64 * 1024);
    this.maxSegments = Math.max(1, Number(options.maxSegments) || 20);
    this.maxMetadataBytes = Math.max(0, Number(options.maxMetadataBytes) || 32 * 1024);
    this.maxRecipients = Math.max(1, Number(options.maxRecipients) || 1000);
  }

  assert(message) {
    if (byteLength(message.body) > this.maxMessageBytes) throw new PhoneValidationError('Phone message exceeds maximum byte size', { code: 'PHONE_MESSAGE_TOO_LARGE' });
    if (Number(message.segments || 1) > this.maxSegments) throw new PhoneValidationError('Phone message exceeds maximum segment count', { code: 'PHONE_SEGMENT_LIMIT' });
    if (byteLength(message.metadata || {}) > this.maxMetadataBytes) throw new PhoneValidationError('Phone metadata exceeds maximum byte size', { code: 'PHONE_METADATA_TOO_LARGE' });
    const recipients = Array.isArray(message.to) ? message.to : [message.to];
    if (recipients.length > this.maxRecipients) throw new PhoneValidationError('Too many phone recipients', { code: 'PHONE_RECIPIENT_LIMIT' });
    return true;
  }
}

export default PayloadLimits;
