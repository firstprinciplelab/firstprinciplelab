// lib/suppression.js
"use strict";


// 3) Automatic suppression (SNS hard bounces / complaints)

// Goal: verify SNS → extract permanently failed recipients → suppress future sends to those addresses.
// We’ll implement:

// A memory suppression list with TTL,

// An SNS endpoint that verifies signatures (zero‑dep RSA/X509) and populates the list,

// A safeSend wrapper that filters recipients before calling send (so your base _normalize never sees suppressed addresses).
class SuppressionList {
  constructor({ ttlMs = 30 * 24 * 3600 * 1000 } = {}) {
    this.ttlMs = ttlMs | 0;
    this.map = new Map(); // email -> expiresAt
  }
  add(address, now = Date.now()) {
    if (!address) return;
    this.map.set(address.toLowerCase(), now + this.ttlMs);
  }
  has(address, now = Date.now()) {
    if (!address) return false;
    const k = address.toLowerCase();
    const exp = this.map.get(k) | 0;
    if (!exp) return false;
    if (now > exp) { this.map.delete(k); return false; }
    return true;
  }
  filter(list) {
    const arr = Array.isArray(list) ? list : (typeof list === "string" && list.length ? list.split(",") : []);
    const kept = [], dropped = [];
    for (const raw of arr) {
      const addr = String(raw).trim();
      if (addr && this.has(addr) === false) kept.push(addr); else if (addr) dropped.push(addr);
    }
    return { kept, dropped };
  }
  size() { return this.map.size; }
}
module.exports = { SuppressionList };


