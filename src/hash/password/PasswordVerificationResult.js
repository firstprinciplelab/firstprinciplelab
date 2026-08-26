'use strict';

export class PasswordVerificationResult {
  constructor(values = {}) {
    this.ok = values.ok === true;
    this.needsRehash = this.ok && values.needsRehash === true;
    this.algorithm = values.algorithm || null;
    this.format = values.format || null;
    this.profile = values.profile || null;
    this.policyVersion = values.policyVersion ?? null;
    this.pepperKeyId = values.pepperKeyId || null;
    this.durationMs = Number(values.durationMs) || 0;
    this.reasons = Object.freeze(Array.isArray(values.reasons) ? values.reasons.slice() : []);
    if (values.upgradedHash) this.upgradedHash = values.upgradedHash;
    if (values.attempts != null) this.attempts = values.attempts;
    Object.freeze(this);
  }

  valueOf() { return this.ok; }
  toJSON() { return { ...this }; }
}

export default PasswordVerificationResult;
