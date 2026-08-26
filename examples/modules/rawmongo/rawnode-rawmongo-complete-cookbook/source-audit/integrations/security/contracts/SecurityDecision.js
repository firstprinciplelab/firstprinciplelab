'use strict';

import { deepFreeze, normalizeSeverity, randomId, redact } from '../support/safe.js';

const EFFECTS = new Set(['allow', 'deny', 'challenge', 'defer']);

export class SecurityDecision {
  constructor(input = {}) {
    const effect = EFFECTS.has(String(input.effect || input.outcome || '').toLowerCase())
      ? String(input.effect || input.outcome).toLowerCase()
      : (input.allowed === false ? 'deny' : 'allow');
    this.id = input.id || randomId('decision');
    this.effect = effect;
    this.allowed = effect === 'allow';
    this.denied = effect === 'deny';
    this.challenge = effect === 'challenge';
    this.deferred = effect === 'defer';
    this.code = String(input.code || (this.allowed ? 'SECURITY_ALLOWED' : `SECURITY_${effect.toUpperCase()}`));
    this.message = input.message || null;
    this.severity = normalizeSeverity(input.severity || (this.allowed ? 'info' : 'high'));
    this.policy = input.policy || null;
    this.operation = input.operation || null;
    this.reasons = deepFreeze(Array.isArray(input.reasons) ? input.reasons.map((entry) => redact(entry)) : []);
    this.obligations = deepFreeze(Array.isArray(input.obligations) ? input.obligations.map((entry) => redact(entry)) : []);
    this.riskScore = Number.isFinite(Number(input.riskScore)) ? Math.max(0, Math.min(100, Number(input.riskScore))) : null;
    this.retryAfterMs = Math.max(0, Number(input.retryAfterMs) || 0);
    this.metadata = deepFreeze(redact(input.metadata || {}));
    this.decidedAt = input.decidedAt || new Date().toISOString();
    Object.freeze(this);
  }

  static allow(input = {}) { return new SecurityDecision({ ...input, effect: 'allow' }); }
  static deny(input = {}) { return new SecurityDecision({ ...input, effect: 'deny' }); }
  static challenge(input = {}) { return new SecurityDecision({ ...input, effect: 'challenge' }); }
  static defer(input = {}) { return new SecurityDecision({ ...input, effect: 'defer' }); }

  toJSON() {
    return {
      id: this.id,
      effect: this.effect,
      allowed: this.allowed,
      denied: this.denied,
      challenge: this.challenge,
      deferred: this.deferred,
      code: this.code,
      message: this.message,
      severity: this.severity,
      policy: this.policy,
      operation: this.operation,
      reasons: this.reasons,
      obligations: this.obligations,
      riskScore: this.riskScore,
      retryAfterMs: this.retryAfterMs,
      metadata: this.metadata,
      decidedAt: this.decidedAt,
    };
  }
}

export default SecurityDecision;
