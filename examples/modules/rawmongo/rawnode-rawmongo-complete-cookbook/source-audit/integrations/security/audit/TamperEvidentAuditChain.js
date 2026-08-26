'use strict';

import { hmacSha256, safeEqual, sha256, stableStringify } from '../support/safe.js';

export class TamperEvidentAuditChain {
  constructor(options = {}) {
    this.key = options.key || null;
    this.stream = options.stream || 'application';
    this.previousHash = options.previousHash || '0'.repeat(64);
    this.sequence = Math.max(0, Number(options.sequence) || 0);
    this.algorithm = this.key ? 'hmac-sha256' : 'sha256';
  }

  next(event) {
    const body = {
      stream: this.stream,
      sequence: ++this.sequence,
      previousHash: this.previousHash,
      event: withoutChain(event?.toJSON?.() || event),
    };
    const hash = this.key ? hmacSha256(this.key, stableStringify(body)) : sha256(stableStringify(body));
    this.previousHash = hash;
    return Object.freeze({ ...body, hash });
  }

  checkpoint() {
    return Object.freeze({ previousHash: this.previousHash, sequence: this.sequence });
  }

  restore(checkpoint = {}) {
    if (!checkpoint || typeof checkpoint !== 'object') return false;
    const sequence = Number(checkpoint.sequence);
    if (!Number.isSafeInteger(sequence) || sequence < 0 || typeof checkpoint.previousHash !== 'string') return false;
    this.sequence = sequence;
    this.previousHash = checkpoint.previousHash;
    return true;
  }

  verify(entries = [], options = {}) {
    let previousHash = options.previousHash || '0'.repeat(64);
    let sequence = Number(options.sequence) || 0;
    const failures = [];
    for (const entry of entries) {
      sequence++;
      if (entry.sequence !== sequence) failures.push({ code: 'SECURITY_AUDIT_SEQUENCE_GAP', expected: sequence, actual: entry.sequence });
      if (entry.previousHash !== previousHash) failures.push({ code: 'SECURITY_AUDIT_PREVIOUS_HASH_MISMATCH', sequence, expected: previousHash, actual: entry.previousHash });
      const body = { stream: entry.stream, sequence: entry.sequence, previousHash: entry.previousHash, event: withoutChain(entry.event) };
      const expected = this.key ? hmacSha256(this.key, stableStringify(body)) : sha256(stableStringify(body));
      if (!safeEqual(expected, entry.hash)) failures.push({ code: 'SECURITY_AUDIT_HASH_MISMATCH', sequence, expected, actual: entry.hash });
      previousHash = entry.hash;
    }
    return { ok: failures.length === 0, checked: entries.length, failures, previousHash, sequence };
  }

  snapshot() { return { stream: this.stream, algorithm: this.algorithm, previousHash: this.previousHash, sequence: this.sequence }; }
}

function withoutChain(event) { const output = { ...(event || {}) }; delete output.hash; delete output.previousHash; return output; }
export default TamperEvidentAuditChain;
