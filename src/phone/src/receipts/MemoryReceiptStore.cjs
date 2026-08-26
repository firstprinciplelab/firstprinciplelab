"use strict";

class MemoryReceiptStore {
  constructor(options = {}) {
    this.maxEvents = Number(options.maxEvents || 100_000);
    this.events = new Map();
    this.states = new Map();
  }
  async hasEvent(id) { return id ? this.events.has(String(id)) : false; }
  async markEvent(id, ttlMs = 24 * 60 * 60 * 1000) {
    if (!id) return;
    this.events.set(String(id), Date.now() + ttlMs);
    if (this.events.size > this.maxEvents) this._trimEvents();
  }
  async getState(provider, providerMessageId) { return this.states.get(`${provider}:${providerMessageId}`) || null; }
  async setState(provider, providerMessageId, state) { this.states.set(`${provider}:${providerMessageId}`, state); return state; }
  _trimEvents() {
    const now = Date.now();
    for (const [key, expiresAt] of this.events) {
      if (expiresAt <= now || this.events.size > this.maxEvents) this.events.delete(key);
      if (this.events.size <= this.maxEvents) break;
    }
  }
  snapshot() { return { type: 'memory', events: this.events.size, states: this.states.size }; }
  async close() { this.events.clear(); this.states.clear(); }
}

module.exports = { MemoryReceiptStore };
