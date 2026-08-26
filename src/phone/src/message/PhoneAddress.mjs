'use strict';

import { PhoneNumberValidator } from '../security/PhoneNumberValidator.mjs';

export class PhoneAddress {
  constructor(value, options = {}) {
    const validator = options.validator || new PhoneNumberValidator(options);
    this.value = validator.normalize(value, options);
    Object.freeze(this);
  }
  toString() { return this.value; }
  toJSON() { return this.value; }
}

export default PhoneAddress;
