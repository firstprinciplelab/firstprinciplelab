'use strict';

import { deepFreeze, deepMerge, isPlainObject } from '../internal/value.js';
import { hashError } from '../errors/HashError.js';
import { getBuiltinProfile } from './profiles.js';

const ALGORITHMS = new Set(['scrypt', 'pbkdf2', 'argon2id']);
const NORMALIZATIONS = new Set(['none', 'NFC', 'NFD', 'NFKC', 'NFKD']);
const INPUT_MODES = new Set(['focused-v1', 'buffer-or-string-v1', 'normalized-v2']);
const PEPPER_INPUT_MODES = new Set(['focused-v1', 'raw']);
const PEPPER_MODES = new Set(['none', 'append', 'prefix-null', 'hmac-sha512', 'argon2-secret']);

export class HashPolicy {
  constructor(input = {}, options = {}) {
    if (input instanceof HashPolicy) return input;

    const source = typeof input === 'string' ? { name: input } : (input || {});
    const requestedName = String(source.name || source.profile || 'focused-v1');
    const baseName = getBuiltinProfile(requestedName)
      ? requestedName
      : String(source.extends || source.baseProfile || (getBuiltinProfile(source.profile) ? source.profile : 'focused-v1'));
    const base = getBuiltinProfile(baseName);
    if (!base) throw hashError('HashConfigurationError', `Unknown hash profile: ${baseName}`);

    const merged = deepMerge(base, source, { name: requestedName });
    validatePolicy(merged, options);
    Object.assign(this, deepFreeze(merged));
  }

  with(overrides = {}, options = {}) {
    return new HashPolicy(deepMerge(this.toJSON(), overrides, {
      name: overrides.name || this.name,
      baseProfile: getBuiltinProfile(overrides.name || this.name) ? undefined : this.name,
    }), options);
  }

  toJSON() {
    return policySnapshot(this);
  }
}

export function validatePolicy(policy, options = {}) {
  if (!policy || typeof policy !== 'object') throw hashError('HashConfigurationError', 'Hash policy must be an object');
  if (!ALGORITHMS.has(policy.algorithm)) throw hashError('HashConfigurationError', `Unsupported policy algorithm: ${policy.algorithm}`);
  if (!NORMALIZATIONS.has(policy.normalization)) throw hashError('HashConfigurationError', `Unsupported password normalization: ${policy.normalization}`);
  if (!INPUT_MODES.has(policy.inputMode)) throw hashError('HashConfigurationError', `Unsupported password input mode: ${policy.inputMode}`);
  if (!PEPPER_INPUT_MODES.has(policy.pepperInputMode)) throw hashError('HashConfigurationError', `Unsupported pepper input mode: ${policy.pepperInputMode}`);
  if (!PEPPER_MODES.has(policy.pepperMode)) throw hashError('HashConfigurationError', `Unsupported pepper mode: ${policy.pepperMode}`);
  if (policy.testOnly === true && options.production === true) {
    throw hashError('HashConfigurationError', 'The testing hash profile is forbidden in production');
  }

  validateScrypt(policy.scrypt, policy.limits?.scrypt);
  validatePbkdf2(policy.pbkdf2, policy.limits?.pbkdf2);
  validateArgon2(policy.argon2id, policy.limits?.argon2id);
  return true;
}

function validateScrypt(params = {}, limits = {}) {
  integer(params.ln, 'scrypt.ln', limits.minLn ?? 10, limits.maxLn ?? 20);
  integer(params.r, 'scrypt.r', Math.max(1, limits.minR ?? 1), limits.maxR ?? 32);
  integer(params.p, 'scrypt.p', limits.minP ?? 1, limits.maxP ?? 16);
  integer(params.dkLen, 'scrypt.dkLen', 16, 1024);
  integer(params.saltLen, 'scrypt.saltLen', 8, 1024);
  const estimated = 128 * (2 ** params.ln) * params.r;
  if (!Number.isSafeInteger(estimated) || estimated > (limits.maxMemoryBytes ?? 512 * 1024 * 1024)) {
    throw hashError('HashConfigurationError', 'scrypt parameters exceed the policy memory limit');
  }
}

function validatePbkdf2(params = {}, limits = {}) {
  integer(params.iter, 'pbkdf2.iter', limits.minIterations ?? 1, limits.maxIterations ?? 5_000_000);
  if (params.digest !== 'sha256') throw hashError('HashConfigurationError', 'Only PBKDF2-SHA-256 is supported for PHC records');
  integer(params.dkLen, 'pbkdf2.dkLen', 16, 1024);
  integer(params.saltLen, 'pbkdf2.saltLen', 8, 1024);
}

function validateArgon2(params = {}, limits = {}) {
  integer(params.memory, 'argon2id.memory', limits.minMemoryKiB ?? 8, limits.maxMemoryKiB ?? 512 * 1024);
  integer(params.passes, 'argon2id.passes', limits.minPasses ?? 1, limits.maxPasses ?? 16);
  integer(params.parallelism, 'argon2id.parallelism', limits.minParallelism ?? 1, limits.maxParallelism ?? 32);
  integer(params.tagLength, 'argon2id.tagLength', 16, 1024);
  integer(params.saltLen, 'argon2id.saltLen', 8, 1024);
  integer(params.version, 'argon2id.version', 19, 19);
  if (params.memory < 8 * params.parallelism) {
    throw hashError('HashConfigurationError', 'argon2id.memory must be at least 8 × parallelism');
  }
}

function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw hashError('HashConfigurationError', `${name} must be a safe integer between ${min} and ${max}`);
  }
}

export function policySnapshot(policy) {
  const clone = (value) => {
    if (Array.isArray(value)) return value.map(clone);
    if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
    return value;
  };
  return Object.fromEntries(Object.entries(policy || {}).filter(([, value]) => typeof value !== 'function').map(([key, value]) => [key, clone(value)]));
}

export default HashPolicy;
