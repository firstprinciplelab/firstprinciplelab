'use strict';

function TokenBucket(capacity, refillPerSec) {
  this.capacity = typeof capacity === 'number' && capacity > 0 ? capacity : 50;
  this.refillPerSec = typeof refillPerSec === 'number' && refillPerSec > 0 ? refillPerSec : 25;
  this.tokens = this.capacity;
  this.lastRefill = Date.now();
}

TokenBucket.prototype._refill = function _refill() {
  const now = Date.now();
  const deltaMs = now - this.lastRefill;
  if (deltaMs <= 0) return;
  const add = (deltaMs / 1000) * this.refillPerSec;
  this.tokens = Math.min(this.capacity, this.tokens + add);
  this.lastRefill = now;
};

TokenBucket.prototype.tryRemove = function tryRemove(n) {
  const need = typeof n === 'number' && n > 0 ? n : 1;
  this._refill();
  if (this.tokens >= need) {
    this.tokens -= need;
    return { allowed: true, waitMs: 0 };
  }
  const missing = need - this.tokens;
  const seconds = missing / this.refillPerSec;
  const ms = Math.ceil(seconds * 1000);
  return { allowed: false, waitMs: ms };
};

export default { TokenBucket };
export  { TokenBucket };


