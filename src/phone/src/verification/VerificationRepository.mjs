'use strict';
export class VerificationRepository {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 1_000_000); this.map = new Map(); }
  key(destination, purpose, tenantId = '') { return `${tenantId}:${purpose}:${destination}`; }
  async put(challenge) { if (this.map.size >= this.maxEntries && !this.map.has(challenge.key)) this.map.delete(this.map.keys().next().value); this.map.set(challenge.key, challenge); return challenge; }
  async get(key) { const value = this.map.get(key); if (!value) return null; if (value.expiresAt <= Date.now()) { this.map.delete(key); return null; } return value; }
  async delete(key) { return this.map.delete(key); }
  snapshot() { return { size: this.map.size, maxEntries: this.maxEntries }; }
}
export default VerificationRepository;
