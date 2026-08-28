'use strict';

import { deepFreeze } from '../Support/canonical.js';

export class DeliveryResult {
  constructor(input = {}) {
    this.ok = input.ok !== false;
    this.channel = String(input.channel || 'unknown');
    this.status = String(input.status || (this.ok ? 'DELIVERED' : 'FAILED')).toUpperCase();
    this.messageId = input.messageId == null ? null : String(input.messageId);
    this.required = input.required === true;
    this.skipped = input.skipped === true;
    this.details = deepFreeze({ ...(input.details || {}) });
    deepFreeze(this);
  }
  toJSON() { return { ...this }; }
}

export default DeliveryResult;
