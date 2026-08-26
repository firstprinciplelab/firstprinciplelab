'use strict';
export class MemoryReceiptStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 1_000_000); this.messages = new Map(); this.receipts = []; }
  async get(provider, providerMessageId) { return this.messages.get(`${provider}:${providerMessageId}`) || null; }
  async update(receipt) { const key = `${receipt.provider}:${receipt.providerMessageId}`; const current = this.messages.get(key) || {}; const value = { ...current, ...receipt, updatedAt: new Date() }; this.messages.set(key, value); this.receipts.push(value); if (this.receipts.length > this.maxEntries) this.receipts.splice(0, this.receipts.length - this.maxEntries); return value; }
  async history(options = {}) { return this.receipts.filter((item) => !options.providerMessageId || item.providerMessageId === options.providerMessageId).slice(-(options.limit || 100)); }
  snapshot() { return { messages: this.messages.size, receipts: this.receipts.length }; }
}
export default MemoryReceiptStore;
