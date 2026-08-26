'use strict';

import { hashError } from '../../errors/HashError.js';

export class Pbkdf2Driver {
  constructor() { this.name = 'pbkdf2'; this.id = 'pbkdf2-sha256'; }

  params(policy, overrides = {}) {
    const source = { ...policy.pbkdf2, ...overrides };
    return { iter: source.iter, dkLen: source.dkLen, digest: source.digest || 'sha256', saltLen: source.saltLen };
  }

  validate(params, limits, options = {}) {
    integer(params.iter, 'pbkdf2.iter', limits.minIterations, limits.maxIterations);
    integer(params.dkLen, 'pbkdf2.dkLen', 16, options.maxHashBytes || 1024);
    if (params.saltLen != null) integer(params.saltLen, 'pbkdf2.saltLen', options.minSaltBytes || 8, options.maxSaltBytes || 1024);
    if ((params.digest || 'sha256') !== 'sha256') throw hashError('PolicyViolationError', 'Only PBKDF2-SHA-256 is supported');
    return { ...params, digest: 'sha256' };
  }

  async derive(runtime, request, options) {
    return runtime.derive({ ...request, algorithm: 'pbkdf2' }, options);
  }
}

function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw hashError('WeakParamError', `${name} must be a safe integer between ${min} and ${max}`);
}

export default Pbkdf2Driver;
