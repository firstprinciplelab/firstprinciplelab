'use strict';

import { deepFreeze, uniqueStrings } from '../support.js';

export const AssuranceLevel = Object.freeze({
  ANONYMOUS: 0,
  SINGLE_FACTOR: 1,
  MULTI_FACTOR: 2,
  PHISHING_RESISTANT: 3,
  HARDWARE_BOUND: 4,
});

const METHOD_LEVELS = Object.freeze({
  password: AssuranceLevel.SINGLE_FACTOR,
  session: AssuranceLevel.SINGLE_FACTOR,
  remember: AssuranceLevel.SINGLE_FACTOR,
  api_token: AssuranceLevel.SINGLE_FACTOR,
  jwt: AssuranceLevel.SINGLE_FACTOR,
  totp: AssuranceLevel.MULTI_FACTOR,
  recovery_code: AssuranceLevel.MULTI_FACTOR,
  trusted_device: AssuranceLevel.MULTI_FACTOR,
  passkey: AssuranceLevel.PHISHING_RESISTANT,
  webauthn: AssuranceLevel.PHISHING_RESISTANT,
  security_key: AssuranceLevel.HARDWARE_BOUND,
  mtls: AssuranceLevel.HARDWARE_BOUND,
});

export class AssuranceManager {
  constructor(options = {}) {
    this.options = Object.freeze({
      defaultRequired: Number(options.defaultRequired || 0),
      sensitiveRequired: Number(options.sensitiveRequired || AssuranceLevel.MULTI_FACTOR),
      methodLevels: Object.freeze({ ...METHOD_LEVELS, ...(options.methodLevels || {}) }),
      maxAuthenticationAgeMs: Number(options.maxAuthenticationAgeMs || 0),
    });
  }

  evaluate(input = {}) {
    const methods = uniqueStrings(input.methods || input.amr || []);
    let level = Number(input.level || 0);
    for (const method of methods) level = Math.max(level, Number(this.options.methodLevels[method] || 0));
    if (methods.length >= 2 && level < AssuranceLevel.MULTI_FACTOR) level = AssuranceLevel.MULTI_FACTOR;
    const authenticatedAt = normalizeDate(input.authenticatedAt);
    const ageMs = authenticatedAt ? Math.max(0, Date.now() - authenticatedAt.getTime()) : null;
    const stale = !!(this.options.maxAuthenticationAgeMs > 0 && ageMs != null && ageMs > this.options.maxAuthenticationAgeMs);
    return deepFreeze({ level, name: nameOf(level), methods, authenticatedAt, ageMs, stale });
  }

  required(input = {}) {
    const value = input.required ?? input.minimum ?? (input.sensitive ? this.options.sensitiveRequired : this.options.defaultRequired);
    return normalizeLevel(value);
  }

  inspect(input = {}, requirement = {}) {
    const current = this.evaluate(input);
    const required = this.required(requirement);
    const ok = !current.stale && current.level >= required.level;
    return deepFreeze({
      ok,
      current,
      required,
      challenge: ok ? null : {
        type: 'step-up',
        requiredLevel: required.level,
        requiredName: required.name,
        allowedMethods: [...(requirement.allowedMethods || ['totp', 'passkey', 'security_key'])],
        reason: current.stale ? 'authentication_stale' : 'insufficient_assurance',
      },
    });
  }

  snapshot() {
    return deepFreeze({
      defaultRequired: this.options.defaultRequired,
      sensitiveRequired: this.options.sensitiveRequired,
      maxAuthenticationAgeMs: this.options.maxAuthenticationAgeMs,
      methodLevels: { ...this.options.methodLevels },
    });
  }

  close() { return Promise.resolve(this.snapshot()); }
}

function normalizeLevel(value) {
  if (value && typeof value === 'object') return deepFreeze({ level: Number(value.level || 0), name: String(value.name || nameOf(value.level)) });
  if (typeof value === 'string') {
    const normalized = value.toLowerCase();
    const level = normalized === 'hardware-bound' || normalized === 'hardware_bound' ? 4
      : normalized === 'phishing-resistant' || normalized === 'phishing_resistant' ? 3
        : normalized === 'mfa' || normalized === 'multi-factor' ? 2
          : normalized === 'single-factor' ? 1 : 0;
    return deepFreeze({ level, name: nameOf(level) });
  }
  const level = Number(value || 0);
  return deepFreeze({ level: Number.isFinite(level) ? level : 0, name: nameOf(level) });
}
function nameOf(level) {
  return level >= 4 ? 'hardware-bound'
    : level >= 3 ? 'phishing-resistant'
      : level >= 2 ? 'multi-factor'
        : level >= 1 ? 'single-factor' : 'anonymous';
}
function normalizeDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default AssuranceManager;
