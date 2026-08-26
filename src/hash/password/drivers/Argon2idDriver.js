'use strict';

import { hashError } from '../../errors/HashError.js';

export class Argon2idDriver {
  constructor() { this.name = 'argon2id'; this.id = 'argon2id'; }

  params(policy, overrides = {}) {
    const source = { ...policy.argon2id, ...overrides };
    return {
      memory: source.memory,
      passes: source.passes,
      parallelism: source.parallelism,
      tagLength: source.tagLength || source.dkLen,
      saltLen: source.saltLen,
      version: source.version || 19,
    };
  }

  validate(params, limits, options = {}) {
    integer(params.memory, 'argon2id.memory', limits.minMemoryKiB, limits.maxMemoryKiB);
    integer(params.passes, 'argon2id.passes', limits.minPasses, limits.maxPasses);
    integer(params.parallelism, 'argon2id.parallelism', limits.minParallelism, limits.maxParallelism);
    integer(params.tagLength, 'argon2id.tagLength', 16, options.maxHashBytes || 1024);
    if (params.saltLen != null) integer(params.saltLen, 'argon2id.saltLen', options.minSaltBytes || 8, options.maxSaltBytes || 1024);
    if ((params.version || 19) !== 19) throw hashError('PolicyViolationError', 'Only Argon2 version 19 is supported');
    if (params.memory < 8 * params.parallelism) throw hashError('PolicyViolationError', 'argon2id.memory must be at least 8 × parallelism');
    return { ...params, version: 19 };
  }

  async derive(runtime, request, options) {
    if (!runtime.capabilities().argon2id) throw hashError('UnsupportedAlgorithmError', 'Native Argon2id is unavailable in this Node.js runtime');
    return runtime.derive({ ...request, algorithm: 'argon2id' }, options);
  }
}

function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw hashError('WeakParamError', `${name} must be a safe integer between ${min} and ${max}`);
}

export default Argon2idDriver;
