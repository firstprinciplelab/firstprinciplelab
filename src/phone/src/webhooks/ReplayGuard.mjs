'use strict';

import { WebhookVerificationError } from '../errors/index.mjs';

export class ReplayGuard {
  constructor(options = {}) { this.windowMs = Math.max(1000, Number(options.windowMs) || 5 * 60 * 1000); this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.entries = new Map(); }
  check(key, timestamp = Date.now()) { const now = Date.now(); const time = Number(timestamp) < 10_000_000_000 ? Number(timestamp) * 1000 : Number(timestamp); if (Math.abs(now - time) > this.windowMs) throw new WebhookVerificationError('Phone webhook timestamp is outside the replay window'); const id = String(key); const expiry = this.entries.get(id); if (expiry && expiry > now) throw new WebhookVerificationError('Phone webhook replay detected'); if (this.entries.size >= this.maxEntries && !this.entries.has(id)) this.entries.delete(this.entries.keys().next().value); this.entries.set(id, now + this.windowMs); return true; }
}
export default ReplayGuard;
