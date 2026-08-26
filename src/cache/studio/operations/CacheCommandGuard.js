'use strict';

import { CacheMutationDeniedError } from '../errors/CacheStudioError.js';

export class CacheCommandGuard {
  constructor(options = {}) {
    this.allowMutations = options.allowMutations === true;
    this.requireReason = options.requireReason !== false;
    this.environment = String(
      options.environment
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
    ).toLowerCase();
    this.allowedOperations = new Set(options.allowedOperations || []);
  }

  assert(operation, options = {}) {
    const name = String(operation || 'mutation');
    if (!this.allowMutations && options.allowMutation !== true) {
      throw new CacheMutationDeniedError(name, {
        reason: 'CACHE_STUDIO_CLI_MUTATIONS is disabled',
      });
    }
    if (
      this.allowedOperations.size
      && !this.allowedOperations.has(name)
      && options.allowMutation !== true
    ) {
      throw new CacheMutationDeniedError(name, {
        reason: 'Operation is not allowlisted',
      });
    }
    if (this.requireReason && !String(options.reason || '').trim()) {
      throw new CacheMutationDeniedError(name, {
        reason: 'A mutation reason is required',
      });
    }
    if (options.apply !== true) {
      throw new CacheMutationDeniedError(name, {
        reason: '--apply is required',
      });
    }
    return true;
  }
}

export default CacheCommandGuard;
