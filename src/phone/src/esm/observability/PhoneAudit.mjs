
'use strict';

import { boundedPush, safeClone } from '../support/utilities.mjs';

export class PhoneAudit {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.limit = Math.max(0, Number(options.limit || 1000));
    this.records = [];
    this.sink = typeof options.sink === 'function' ? options.sink : null;
  }
  async record(action, data = {}) {
    if (!this.enabled) return null;
    const record = Object.freeze({ action, at: new Date().toISOString(), ...safeClone(data) });
    boundedPush(this.records, record, this.limit);
    if (this.sink) await this.sink(record);
    return record;
  }
  snapshot() { return safeClone(this.records); }
  clear() { this.records.length = 0; }
}

export default PhoneAudit;
