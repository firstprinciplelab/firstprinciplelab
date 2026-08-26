'use strict';

export class AccessDecision {
  constructor({ allowed = false, reason = 'unknown', ability = null, user = null, subject = null, context = null, source = null, matched = null, meta = {} } = {}) {
    this.allowed = allowed === true;
    this.denied = !this.allowed;
    this.reason = reason;
    this.ability = ability;
    this.user = user;
    this.subject = subject;
    this.context = context;
    this.source = source;
    this.matched = matched;
    this.meta = meta || {};
    this.at = Date.now();
  }

  static allow(reason = 'allowed', data = {}) {
    return new AccessDecision({ ...data, allowed: true, reason });
  }

  static deny(reason = 'denied', data = {}) {
    return new AccessDecision({ ...data, allowed: false, reason });
  }

  static abstain(reason = 'abstain', data = {}) {
    return new AccessDecision({ ...data, allowed: false, reason, meta: { ...(data.meta || {}), abstain: true } });
  }

  toJSON() {
    return {
      allowed: this.allowed,
      reason: this.reason,
      ability: this.ability,
      source: this.source,
      matched: this.matched ? { name: this.matched.name, effect: this.matched.effect, source: this.matched.source } : null,
      meta: this.meta,
      at: this.at,
    };
  }
}

export default AccessDecision;
