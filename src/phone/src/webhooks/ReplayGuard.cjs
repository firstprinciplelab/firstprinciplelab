"use strict";

const { WebhookVerificationError } = require('../errors/index.cjs');

class ReplayGuard {
  constructor(options = {}) {
    this.windowMs = Number(options.windowMs || 5 * 60 * 1000);
    this.maxEntries = Number(options.maxEntries || 100_000);
    this.seen = new Map();
  }

  assert(id, timestamp = Date.now()) {
    const now = Date.now();
    const time = Number(timestamp || now);
    if (Math.abs(now - time) > this.windowMs) throw new WebhookVerificationError('Webhook timestamp is outside the accepted replay window.', { code: 'PHONE_WEBHOOK_STALE' });
    if (id && this.seen.has(String(id))) throw new WebhookVerificationError('Webhook replay detected.', { code: 'PHONE_WEBHOOK_REPLAY' });
    if (id) this.seen.set(String(id), now + this.windowMs);
    if (this.seen.size > this.maxEntries) this._trim(now);
    return true;
  }

  _trim(now) { for (const [key, expiresAt] of this.seen) { if (expiresAt <= now || this.seen.size > this.maxEntries) this.seen.delete(key); if (this.seen.size <= this.maxEntries) break; } }
}

module.exports = { ReplayGuard };
