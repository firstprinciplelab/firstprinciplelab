'use strict';

import { deepFreeze } from '../../support/safe.js';

export class MemoryAuditSink {
  constructor(options = {}) { this.name = options.name || 'memory'; this.maxItems = Math.max(1, Number(options.maxItems) || 10_000); this.entries = []; this.closed = false; }
  async write(entry) { if (this.closed) throw new Error('Memory security audit sink is closed.'); this.entries.push(deepFreeze(structured(entry))); if (this.entries.length > this.maxItems) this.entries.splice(0, this.entries.length - this.maxItems); return true; }
  async writeBatch(entries) { if (this.closed) throw new Error('Memory security audit sink is closed.'); for (const entry of entries) await this.write(entry); return entries.length; }
  all(options = {}) { const rows = options.reverse ? [...this.entries].reverse() : [...this.entries]; return options.limit ? rows.slice(0, options.limit) : rows; }
  clear() { const count = this.entries.length; this.entries.length = 0; return count; }
  health() { return { ok: !this.closed, ready: !this.closed, live: !this.closed, name: this.name, entries: this.entries.length }; }
  async close() { this.closed = true; }
}
function structured(value) { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); }
export default MemoryAuditSink;
