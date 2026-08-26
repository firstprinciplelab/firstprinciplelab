'use strict';

import { createHash } from 'node:crypto';

export class ReceiptDeduplicator {
  constructor(options = {}) { this.ttlMs = Math.max(1000, Number(options.ttlMs) || 24 * 60 * 60 * 1000); this.maxEntries = Math.max(1, Number(options.maxEntries) || 1_000_000); this.map = new Map(); }
  key(receipt) { return receipt.receiptId || createHash('sha256').update(JSON.stringify([receipt.provider, receipt.providerMessageId, receipt.status, receipt.errorCode, receipt.timestamp])).digest('hex'); }
  async seen(receipt) { const key = this.key(receipt); const expiry = this.map.get(key); if (expiry && expiry > Date.now()) return true; if (this.map.size >= this.maxEntries && !this.map.has(key)) this.map.delete(this.map.keys().next().value); this.map.set(key, Date.now() + this.ttlMs); return false; }
  snapshot() { return { size: this.map.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs }; }
}
export default ReceiptDeduplicator;
