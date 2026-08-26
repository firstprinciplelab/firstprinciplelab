
'use strict';
class RateLimiter {
  constructor(limit = 60, interval = 60_000) { if (typeof limit === 'object') { interval = limit.interval; limit = limit.limit; } this.limit = Math.max(0, Number(limit ?? 60)); this.interval = Math.max(1, Number(interval ?? 60_000)); this.calls = []; }
  async schedule(options = {}) {
    const signal = options.signal;
    while (true) {
      if (signal?.aborted) throw signal.reason || new Error('Rate limiter aborted');
      const now = Date.now(); this.calls = this.calls.filter((timestamp) => now - timestamp < this.interval);
      if (this.calls.length < this.limit || this.limit === 0) { this.calls.push(Date.now()); return; }
      const wait = Math.max(1, this.interval - (now - this.calls[0]));
      await new Promise((resolve, reject) => { const timer = setTimeout(resolve, wait); timer.unref?.(); if (signal) signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason || new Error('Rate limiter aborted')); }, { once: true }); });
    }
  }
  acquire(context = {}, options = {}) { return this.schedule(options); }
  snapshot() { return { limit: this.limit, interval: this.interval, calls: this.calls.length }; }
}
module.exports = RateLimiter;
