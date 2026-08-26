'use strict';

import { PhoneValidationError } from '../errors/index.mjs';

const E164 = /^\+[1-9]\d{7,14}$/;

export class PhoneNumberValidator {
  constructor(options = {}) {
    this.strict = options.strict === true;
    this.defaultCountryCode = options.defaultCountryCode ? String(options.defaultCountryCode).replace(/^\+/, '') : null;
    this.maxLength = Math.max(8, Number(options.maxLength) || 32);
  }

  normalize(value, options = {}) {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new PhoneValidationError('Phone destination must be a string or number', { code: 'PHONE_DESTINATION_INVALID' });
    }
    let input = String(value).trim();
    if (!input || input.length > this.maxLength) throw new PhoneValidationError('Phone destination is empty or too long', { code: 'PHONE_DESTINATION_INVALID' });

    const hadPlus = input.startsWith('+');
    input = input.replace(/[^\d+]/g, '');
    input = `${hadPlus ? '+' : ''}${input.replace(/\+/g, '')}`;
    if (!input.startsWith('+') && this.defaultCountryCode) input = `+${this.defaultCountryCode}${input.replace(/^0+/, '')}`;

    const strict = options.strict ?? this.strict;
    if (strict && !E164.test(input)) {
      throw new PhoneValidationError('Phone destination must use E.164 format', { code: 'PHONE_DESTINATION_E164_REQUIRED' });
    }
    if (!strict && !/^\+?\d{3,20}$/.test(input)) {
      throw new PhoneValidationError('Phone destination contains no usable digits', { code: 'PHONE_DESTINATION_INVALID' });
    }
    return input;
  }

  isValid(value, options = {}) {
    try { this.normalize(value, options); return true; } catch { return false; }
  }
}

export default PhoneNumberValidator;
