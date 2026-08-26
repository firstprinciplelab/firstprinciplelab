'use strict';
import { redact } from '../support/index.js';
export class PhoneOutboxOperations {
  constructor(options = {}) { this.outbox = options.outbox || null; this.flushHandler = options.flush || null; }
  setOutbox(value) { this.outbox = value; return this; }
  stats() { return this.outbox?.snapshot?.() || this.outbox?.stats?.() || null; }
  async flush(options = {}) { if (typeof this.flushHandler === 'function') return redact(await this.flushHandler(options)); for (const method of ['flush', 'dispatch', 'publishPending']) if (typeof this.outbox?.[method] === 'function') return redact(await this.outbox[method](options)); throw new Error('Phone outbox does not expose flush().'); }
  async failed(options = {}) { for (const method of ['failed', 'failedRecords', 'listFailed']) if (typeof this.outbox?.[method] === 'function') return redact(await this.outbox[method](options)); return { ok: true, records: [] }; }
}
export default PhoneOutboxOperations;
