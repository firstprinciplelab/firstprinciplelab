'use strict';

import { JWTConfigurationError, JWTPolicyError, InvalidHeaderError } from '../utils/errors.js';

const DEFAULT_POLICIES = Object.freeze({
  general: Object.freeze({ name: 'general' }),
  access: Object.freeze({
    name: 'access',
    typ: 'at+jwt',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat'],
    maxLifetime: '1h',
  }),
  service: Object.freeze({
    name: 'service',
    typ: 'JWT',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '15m',
  }),
  'id-token': Object.freeze({
    name: 'id-token',
    typ: 'JWT',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat'],
    requireAzpForMultipleAudiences: true,
  }),
  refresh: Object.freeze({
    name: 'refresh',
    typ: 'refresh+jwt',
    requiredClaims: ['sub', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '30d',
  }),
  'email-verification': Object.freeze({
    name: 'email-verification',
    typ: 'verify-email+jwt',
    requiredClaims: ['sub', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '24h',
  }),
  'password-reset': Object.freeze({
    name: 'password-reset',
    typ: 'password-reset+jwt',
    requiredClaims: ['sub', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '30m',
  }),
  'client-assertion': Object.freeze({
    name: 'client-assertion',
    typ: 'JWT',
    requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat', 'jti'],
    requireJti: true,
    maxLifetime: '5m',
  }),
});

function mergePolicy(base, extension) {
  const merged = { ...(base || {}), ...(extension || {}) };
  merged.requiredClaims = Array.from(new Set([...(base?.requiredClaims || []), ...(extension?.requiredClaims || [])]));
  merged.forbiddenClaims = Array.from(new Set([...(base?.forbiddenClaims || []), ...(extension?.forbiddenClaims || [])]));
  if (Array.isArray(merged.algorithms)) merged.algorithms = Object.freeze([...merged.algorithms]);
  return Object.freeze(merged);
}

export class TokenPolicy {
  constructor(name, options = {}) {
    if (typeof name !== 'string' || !name) throw new JWTConfigurationError('Token policy name is required');
    this.name = name;
    this.options = mergePolicy({ name }, options);
    Object.freeze(this);
  }

  signOptions(overrides = {}) {
    const options = { ...this.options.sign, ...overrides };
    if (options.typ === undefined && this.options.typ) options.typ = this.options.typ;
    if (options.algorithms === undefined && this.options.algorithms) options.algorithms = this.options.algorithms;
    return options;
  }

  verifyOptions(overrides = {}) {
    return mergePolicy(this.options, overrides);
  }

  validateHeader(header, options = {}) {
    const expected = options.typ ?? this.options.typ;
    if (expected !== undefined) {
      const accepted = Array.isArray(expected) ? expected : [expected];
      if (!accepted.includes(header.typ)) throw new InvalidHeaderError(`Token type mismatch. Expected ${accepted.join(' or ')}`);
    }
    if (this.options.requireTyp && typeof header.typ !== 'string') throw new InvalidHeaderError('Token header requires "typ"');
    if (this.options.algorithms && !this.options.algorithms.includes(header.alg)) {
      throw new JWTPolicyError(`Algorithm '${header.alg}' is not allowed by token policy '${this.name}'`);
    }
    if (typeof this.options.validateHeader === 'function') {
      const result = this.options.validateHeader(header, options);
      if (result === false) throw new JWTPolicyError(`Header rejected by token policy '${this.name}'`);
      if (typeof result === 'string') throw new JWTPolicyError(result);
    }
    return header;
  }
}

export class TokenPolicyRegistry {
  constructor(policies = {}) {
    this._policies = new Map();
    for (const [name, options] of Object.entries(DEFAULT_POLICIES)) this.register(name, options, { replace: true });
    for (const [name, options] of Object.entries(policies || {})) this.register(name, options, { replace: true });
  }

  register(name, options = {}, config = {}) {
    if (this._policies.has(name) && config.replace !== true) throw new JWTConfigurationError(`Token policy already exists: ${name}`);
    const baseName = options.extends;
    const base = baseName ? this.get(baseName).options : DEFAULT_POLICIES[name] || { name };
    const policy = options instanceof TokenPolicy ? options : new TokenPolicy(name, mergePolicy(base, options));
    this._policies.set(name, policy);
    return policy;
  }

  get(name = 'general') {
    if (name instanceof TokenPolicy) return name;
    if (name && typeof name === 'object') return new TokenPolicy(name.name || 'inline', name);
    const policy = this._policies.get(name);
    if (!policy) throw new JWTConfigurationError(`Unknown token policy: ${name}`);
    return policy;
  }

  has(name) { return this._policies.has(name); }
  names() { return Array.from(this._policies.keys()); }
  snapshot() { return Object.fromEntries(Array.from(this._policies.entries(), ([name, policy]) => [name, policy.options])); }
}

export function createTokenPolicy(name, options) { return new TokenPolicy(name, options); }
export { DEFAULT_POLICIES };

export const defaultTokenPolicyRegistry = new TokenPolicyRegistry();

export function resolveTokenPolicy(input, registry = defaultTokenPolicyRegistry) {
  if (!input) return registry.get('general');
  if (input instanceof TokenPolicy) return input;
  if (typeof input === 'string') return registry.get(input);
  return new TokenPolicy(input.name || 'inline', input);
}
