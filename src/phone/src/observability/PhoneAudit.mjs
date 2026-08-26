'use strict';

import { Redactor } from './Redactor.mjs';

export class PhoneAudit {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 1000);
    this.sink = options.sink || null;
    this.entries = [];
    this.redactor = options.redactor || new Redactor();
  }
  async record(action, data = {}) {
    if (!this.enabled) return null;
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, action, at: new Date(), data: this.redactor.redact(data) };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) this.entries.splice(0, this.entries.length - this.maxEntries);
    if (this.sink?.write) await this.sink.write(entry);
    else if (typeof this.sink === 'function') await this.sink(entry);
    return entry;
  }
  snapshot() { return this.entries.map((entry) => ({ ...entry, data: { ...entry.data } })); }
}

export default PhoneAudit;
