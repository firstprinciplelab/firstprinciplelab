'use strict';

import { hashError } from '../../errors/HashError.js';

export class ScryptDriver {
  constructor() { this.name = 'scrypt'; this.id = 'scrypt'; }

  params(policy, overrides = {}) {
    const source = { ...policy.scrypt, ...overrides };
    return { ln: source.ln, r: source.r, p: source.p, dkLen: source.dkLen, saltLen: source.saltLen };
  }

  validate(params, limits, options = {}) {
    integer(params.ln, 'scrypt.ln', limits.minLn, limits.maxLn);
    integer(params.r, 'scrypt.r', limits.minR, limits.maxR);
    integer(params.p, 'scrypt.p', limits.minP, limits.maxP);
    integer(params.dkLen, 'scrypt.dkLen', 16, options.maxHashBytes || 1024);
    if (params.saltLen != null) integer(params.saltLen, 'scrypt.saltLen', options.minSaltBytes || 8, options.maxSaltBytes || 1024);
    const N = 2 ** params.ln;
    const estimated = 128 * N * params.r;
    if (!Number.isSafeInteger(estimated) || estimated > limits.maxMemoryBytes) {
      throw hashError('PolicyViolationError', 'scrypt parameters exceed the accepted memory budget', { estimated, maximum: limits.maxMemoryBytes });
    }
    return { ...params, N };
  }

  async derive(runtime, request, options) {
    return runtime.derive({ ...request, algorithm: 'scrypt' }, options);
  }
}

function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw hashError('WeakParamError', `${name} must be a safe integer between ${min} and ${max}`);
  }
}

export default ScryptDriver;
