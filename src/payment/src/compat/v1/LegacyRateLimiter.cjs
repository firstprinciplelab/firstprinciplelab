'use strict';

class LegacyRateLimiter {
  constructor(maxCalls = 100, interval = 1000) {
    this.maxCalls = Math.max(1, Number(maxCalls) || 1);
    this.interval = Math.max(1, Number(interval) || 1000);
    this.tokens = this.maxCalls;
    this.updatedAt = Date.now();
    this.waiters = [];
    this.timer = null;
  }
  acquire() {
    this.#refill();
    if (this.tokens > 0) { this.tokens--; return Promise.resolve(); }
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      this.#schedule();
    });
  }
  close() {
    clearTimeout(this.timer);
    for (const resolve of this.waiters.splice(0)) resolve();
  }
  #refill() {
    const now = Date.now();
    const elapsed = now - this.updatedAt;
    if (elapsed < this.interval) return;
    const windows = Math.floor(elapsed / this.interval);
    this.tokens = Math.min(this.maxCalls, this.tokens + windows * this.maxCalls);
    this.updatedAt += windows * this.interval;
    while (this.tokens > 0 && this.waiters.length) { this.tokens--; this.waiters.shift()(); }
  }
  #schedule() {
    if (this.timer) return;
    const wait = Math.max(1, this.interval - (Date.now() - this.updatedAt));
    this.timer = setTimeout(() => { this.timer = null; this.#refill(); if (this.waiters.length) this.#schedule(); }, wait);
    this.timer.unref?.();
  }
}
module.exports = LegacyRateLimiter;
