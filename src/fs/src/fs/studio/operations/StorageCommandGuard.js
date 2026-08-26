'use strict';

import { StorageMutationDeniedError } from '../errors/StorageStudioError.js';
import { csv, parseBool } from '../support/index.js';

export class StorageCommandGuard {
  constructor(options = {}) {
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    this.mutationsEnabled = options.mutationsEnabled ?? parseBool(process.env.STORAGE_CLI_MUTATIONS, this.environment !== 'production');
    this.liveEnabled = options.liveEnabled ?? parseBool(process.env.STORAGE_CLI_LIVE, false);
    this.allowedOperations = new Set(csv(options.allowedOperations ?? process.env.STORAGE_CLI_ALLOWED_OPERATIONS, []));
    this.allowedMounts = new Set(csv(options.allowedMounts ?? process.env.STORAGE_CLI_ALLOWED_MOUNTS, []));
    this.requireReason = options.requireReason ?? parseBool(process.env.STORAGE_CLI_REQUIRE_REASON, this.environment === 'production');
  }

  assert(operation, options = {}) {
    const name = String(operation || '').toLowerCase();
    if (!this.mutationsEnabled) throw new StorageMutationDeniedError('Storage CLI mutations are disabled.', { details: { operation: name, environment: this.environment } });
    if (options.live === true && !this.liveEnabled) throw new StorageMutationDeniedError('Live Storage CLI operations are disabled.', { details: { operation: name } });
    if (this.allowedOperations.size && !this.allowedOperations.has(name) && !this.allowedOperations.has('*')) throw new StorageMutationDeniedError(`Storage operation [${name}] is not allowlisted.`);
    if (this.allowedMounts.size && options.mount && !this.allowedMounts.has(String(options.mount)) && !this.allowedMounts.has('*')) throw new StorageMutationDeniedError(`Storage mount [${options.mount}] is not allowlisted.`);
    if (this.requireReason && !String(options.reason || '').trim()) throw new StorageMutationDeniedError('A non-empty --reason is required for this storage operation.');
    return { allowed: true, operation: name, environment: this.environment };
  }

  snapshot() { return { environment: this.environment, mutationsEnabled: this.mutationsEnabled, liveEnabled: this.liveEnabled, allowedOperations: [...this.allowedOperations], allowedMounts: [...this.allowedMounts], requireReason: this.requireReason }; }
}

export default StorageCommandGuard;
