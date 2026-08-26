
'use strict';

export class PhoneAddress {
  constructor(value, options = {}) {
    this.value = String(value);
    this.kind = options.kind || 'phone';
    this.tenantId = options.tenantId || null;
    Object.freeze(this);
  }
  toString() { return this.value; }
  toJSON() { return this.value; }
}

export default PhoneAddress;
