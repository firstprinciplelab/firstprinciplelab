'use strict';

export class WebhookOrderingGuard {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000));
    this.values = new Map();
  }

  accept(key, timestamp) {
    if (!key || !Number.isFinite(Number(timestamp)) || Number(timestamp) <= 0) {
      return { accepted: true, stale: false, previousTimestamp: null, timestamp: Number(timestamp) || 0 };
    }
    const normalized = String(key);
    const current = Number(timestamp);
    const previous = this.values.get(normalized);
    if (previous != null && current < previous) {
      return { accepted: false, stale: true, previousTimestamp: previous, timestamp: current };
    }
    if (!this.values.has(normalized) && this.values.size >= this.maxEntries) {
      this.values.delete(this.values.keys().next().value);
    }
    // Refresh insertion order so active resources remain retained.
    this.values.delete(normalized);
    this.values.set(normalized, Math.max(previous || 0, current));
    return { accepted: true, stale: false, previousTimestamp: previous ?? null, timestamp: current };
  }

  forget(key) { return this.values.delete(String(key)); }
  clear() { this.values.clear(); }
  snapshot() { return { size: this.values.size, maxEntries: this.maxEntries }; }
}

export default WebhookOrderingGuard;
