'use strict';

export class RetryBudget {
  constructor(options = {}) { this.capacity = Math.max(1, Number(options.capacity ?? 100)); this.refillPerSecond = Math.max(0, Number(options.refillPerSecond ?? 10)); this.tokens = this.capacity; this.updatedAt = Date.now(); this.accepted = 0; this.rejected = 0; }
  refill(now = Date.now()) { const elapsed = Math.max(0, now - this.updatedAt) / 1_000; this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond); this.updatedAt = now; }
  take(cost = 1) { this.refill(); const value = Math.max(0.000001, Number(cost) || 1); if (this.tokens < value) { this.rejected++; return false; } this.tokens -= value; this.accepted++; return true; }
  snapshot() { this.refill(); return { capacity: this.capacity, refillPerSecond: this.refillPerSecond, tokens: this.tokens, accepted: this.accepted, rejected: this.rejected }; }
}
export default RetryBudget;
