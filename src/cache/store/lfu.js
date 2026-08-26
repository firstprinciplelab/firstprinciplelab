'use strict';

/**
 * O(1) LFU policy with insertion-order tie breaking, a bounded frequency
 * counter and repaired minFreq invariants across touch/remove/evict paths.
 */
export class LFUPolicy {
  constructor(options = {}) {
    this.freqs = new Map();
    this.keyFreq = new Map();
    this.minFreq = 0;
    this.maxFrequency = Math.max(2, Number(options.maxFrequency) || 65_535);
  }

  touch(key) {
    if (!this.keyFreq.has(key)) { this.add(key); return; }
    const oldFreq = this.keyFreq.get(key);
    const oldBucket = this.freqs.get(oldFreq);
    oldBucket?.delete(key);
    if (oldBucket?.size === 0) this.freqs.delete(oldFreq);

    const newFreq = Math.min(this.maxFrequency, oldFreq + 1);
    this.keyFreq.set(key, newFreq);
    let bucket = this.freqs.get(newFreq);
    if (!bucket) this.freqs.set(newFreq, (bucket = new Set()));
    // Delete/re-add at the cap keeps recency ordering among equally hot keys.
    bucket.delete(key);
    bucket.add(key);

    if (this.minFreq === oldFreq && !this.freqs.has(oldFreq)) this._advanceMin(oldFreq + 1);
    if (this.minFreq === 0 || newFreq < this.minFreq) this.minFreq = newFreq;
  }

  add(key) {
    if (this.keyFreq.has(key)) { this.touch(key); return; }
    this.keyFreq.set(key, 1);
    let bucket = this.freqs.get(1);
    if (!bucket) this.freqs.set(1, (bucket = new Set()));
    bucket.add(key);
    this.minFreq = 1;
  }

  remove(key) {
    const freq = this.keyFreq.get(key);
    if (freq === undefined) return false;
    const bucket = this.freqs.get(freq);
    bucket?.delete(key);
    if (bucket?.size === 0) this.freqs.delete(freq);
    this.keyFreq.delete(key);

    if (this.keyFreq.size === 0) this.minFreq = 0;
    else if (this.minFreq === freq && !this.freqs.has(freq)) this._recomputeMin();
    return true;
  }

  evict() {
    if (this.keyFreq.size === 0) return null;
    if (!this.minFreq || !this.freqs.get(this.minFreq)?.size) this._recomputeMin();
    const bucket = this.freqs.get(this.minFreq);
    if (!bucket?.size) return null;
    const key = bucket.values().next().value;
    this.remove(key);
    return key;
  }

  /** Explicit, cold-path frequency aging for long-lived stores. */
  age(divisor = 2) {
    const byFrequency = new Map();
    for (const [key, frequency] of this.keyFreq) {
      const next = Math.max(1, Math.floor(frequency / Math.max(2, divisor)));
      this.keyFreq.set(key, next);
      let bucket = byFrequency.get(next);
      if (!bucket) byFrequency.set(next, (bucket = new Set()));
      bucket.add(key);
    }
    this.freqs = byFrequency;
    this._recomputeMin();
    return this.keyFreq.size;
  }

  _advanceMin(start) {
    let candidate = start;
    while (candidate <= this.maxFrequency && !this.freqs.get(candidate)?.size) candidate++;
    if (candidate <= this.maxFrequency) this.minFreq = candidate;
    else this._recomputeMin();
  }

  _recomputeMin() {
    let min = Infinity;
    for (const [frequency, bucket] of this.freqs) {
      if (bucket.size && frequency < min) min = frequency;
    }
    this.minFreq = Number.isFinite(min) ? min : 0;
  }

  assertInvariants() {
    if (this.keyFreq.size === 0) return this.minFreq === 0 && this.freqs.size === 0;
    if (!this.minFreq || !this.freqs.get(this.minFreq)?.size) return false;
    let count = 0;
    for (const [frequency, bucket] of this.freqs) {
      for (const key of bucket) {
        count++;
        if (this.keyFreq.get(key) !== frequency) return false;
      }
    }
    return count === this.keyFreq.size;
  }

  clear() {
    this.freqs.clear();
    this.keyFreq.clear();
    this.minFreq = 0;
  }
}
