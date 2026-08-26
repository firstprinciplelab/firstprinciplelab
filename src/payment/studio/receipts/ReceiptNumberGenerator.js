'use strict';

import { randomBytes } from 'node:crypto';

export class ReceiptNumberGenerator {
  constructor(options = {}) { this.prefix = options.prefix || 'RN'; this.sequence = options.sequence || null; this.node = options.node || process.pid.toString(36).toUpperCase(); this.lastMs = 0; this.counter = 0; }
  async next(context = {}) {
    if (typeof this.sequence === 'function') return String(await this.sequence(context));
    const now = Date.now(); this.counter = now === this.lastMs ? this.counter + 1 : 0; this.lastMs = now;
    const date = new Date(now); const y = date.getUTCFullYear(); const m = String(date.getUTCMonth() + 1).padStart(2, '0'); const d = String(date.getUTCDate()).padStart(2, '0');
    return `${this.prefix}-${y}${m}${d}-${now.toString(36).toUpperCase()}-${this.node}-${this.counter.toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;
  }
}
export default ReceiptNumberGenerator;
