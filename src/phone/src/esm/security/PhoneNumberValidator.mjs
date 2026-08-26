
'use strict';

import { PhoneValidationError } from '../errors/PhoneError.mjs';

export class PhoneNumberValidator {
  constructor(options = {}) {
    this.strict = options.strict === true;
    this.defaultCountryCode = options.defaultCountryCode ? String(options.defaultCountryCode).replace(/\D/g, '') : '';
    this.minDigits = Number(options.minDigits || 8);
    this.maxDigits = Number(options.maxDigits || 15);
  }

  normalize(value, options = {}) {
    if (typeof value !== 'string' && typeof value !== 'number') throw new PhoneValidationError('Phone recipient must be a string or number');
    const input = String(value).trim();
    if (!input) throw new PhoneValidationError('Phone recipient is required');
    const hadPlus = input.startsWith('+');
    let digits = input.replace(/\D/g, '');
    if (!hadPlus && (options.defaultCountryCode || this.defaultCountryCode)) digits = `${options.defaultCountryCode || this.defaultCountryCode}${digits}`;
    if (digits.length < this.minDigits || digits.length > this.maxDigits) {
      throw new PhoneValidationError(`Phone recipient must contain between ${this.minDigits} and ${this.maxDigits} digits`);
    }
    if ((options.strict ?? this.strict) && !hadPlus && !(options.defaultCountryCode || this.defaultCountryCode)) {
      throw new PhoneValidationError('Strict phone numbers must use E.164 format beginning with "+"');
    }
    return `+${digits}`;
  }

  legacy(value) {
    if (value == null) throw new PhoneValidationError('Phone recipient is required');
    const sanitized = String(value).replace(/[^\d+\-\s]/g, '').trim();
    if (!sanitized) throw new PhoneValidationError('Phone recipient is required');
    return sanitized;
  }
}

export default PhoneNumberValidator;
