'use strict';

// src/udp/utils/reassembly.js

export class ReassemblyBucket {
  constructor(options = {}) {
    this.options = {
      timeoutMs: options.timeoutMs ?? 5000,
      maxBuckets: options.maxBuckets ?? 128,
      maxParts: options.maxParts ?? 256,
      maxBytes: options.maxBytes ?? 256 * 1024
    };
    this.buckets = new Map(); // Map<FragID, Bucket>
  }

  /**
   * Adds a fragment to the bucket.
   * @returns {Buffer|null} Returns the full Buffer if complete, else null.
   */
  add(fragId, index, total, data, now = Date.now()) {
    if (!Number.isInteger(total) || total <= 0 || total > this.options.maxParts) return null;
    if (!Number.isInteger(index) || index < 0 || index >= total) return null;
    if (!Buffer.isBuffer(data)) return null;

    let bucket = this.buckets.get(fragId);

    if (!bucket) {
      // Evict oldest bucket if over limit (insertion-order Map)
      if (this.buckets.size >= this.options.maxBuckets) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) this.buckets.delete(oldestKey);
      }

      bucket = {
        count: 0,
        total,
        parts: new Array(total),
        bytes: 0,
        createdAt: now,
        lastUpdate: now
      };
      this.buckets.set(fragId, bucket);
    }

    // Security: prevent malicious changes
    if (bucket.total !== total) return null;

    // Idempotency: already have this part
    if (bucket.parts[index]) return null;

    bucket.parts[index] = data;
    bucket.count++;
    bucket.bytes += data.length;
    bucket.lastUpdate = now;

    // Memory-bomb protection
    if (bucket.bytes > this.options.maxBytes) {
      this.buckets.delete(fragId);
      return null;
    }

    if (bucket.count !== bucket.total) return null;

    // Reassemble with a single allocation (faster/safer than Buffer.concat for many parts)
    const out = Buffer.allocUnsafe(bucket.bytes);
    let offset = 0;
    for (let i = 0; i < bucket.total; i++) {
      const part = bucket.parts[i];
      if (!part) {
        this.buckets.delete(fragId);
        return null;
      }
      part.copy(out, offset);
      offset += part.length;
    }

    this.buckets.delete(fragId);
    return out;
  }

  cleanup(now = Date.now()) {
    const timeoutMs = this.options.timeoutMs;
    for (const [id, bucket] of this.buckets) {
      if (now - bucket.lastUpdate > timeoutMs) {
        this.buckets.delete(id);
      }
    }
  }

  clear() {
    this.buckets.clear();
  }

  size() {
    return this.buckets.size;
  }
}
