'use strict';

import { StoragePolicyDeniedError } from '../errors/StorageStudioError.js';

export class DownloadAuthorization {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.authorizer = options.authorizer || null;
  }

  async authorize(uri, options = {}) {
    const metadata = options.metadata || null;
    const visibility = options.visibility || metadata?.visibility || metadata?.customMeta?.visibility || 'private';
    if (visibility === 'public' && options.forceAuthorization !== true) return { allowed: true, visibility, reason: 'public' };
    if (typeof this.authorizer === 'function') {
      const result = await this.authorizer({ uri, action: 'read', metadata, principal: options.principal || null, tenantId: options.tenantId || null, context: options.context || {} });
      if (result === true || result?.allowed === true) return { allowed: true, visibility, reason: result?.reason || 'authorizer' };
      throw new StoragePolicyDeniedError('Download authorization denied.', { details: { uri, visibility, reason: result?.reason || null } });
    }
    const engine = this.engineResolver();
    if (engine?.checkAccess) {
      const allowed = await engine.checkAccess(uri, 'read', options.authContext || options.principal || {}, options.attributes || {});
      if (allowed === true || allowed?.allowed === true) return { allowed: true, visibility, reason: 'rnfs-policy' };
    }
    if (options.allowUnauthenticated === true) return { allowed: true, visibility, reason: 'explicit-override' };
    throw new StoragePolicyDeniedError('Private asset download requires authorization.', { details: { uri, visibility } });
  }
}

export default DownloadAuthorization;
