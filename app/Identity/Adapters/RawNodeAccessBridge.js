'use strict';

import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';

function root(module) { return module?.default ?? module?.Access ?? module?.access ?? module; }

export default class RawNodeAccessBridge {
  constructor(service, { strict = false } = {}) { this.service = root(service); this.strict = strict; }

  async can(actor, permission, resource = null) {
    for (const target of [actor?.access, this.service]) {
      for (const name of ['can', 'allows', 'check', 'authorize']) {
        if (typeof target?.[name] !== 'function') continue;
        const result = await target[name](actor, permission, resource);
        if (typeof result === 'boolean') return result;
        if (result && typeof result.allowed === 'boolean') return result.allowed;
      }
    }
    if (this.strict) throw new IdentityConfigurationError('RawNode Access is required but no supported authorization contract is bound.');
    return Array.isArray(actor?.permissions) && actor.permissions.includes(permission);
  }

  async synchronize({ actorId, organizationId, roles, permissions }) {
    if (!this.service) {
      if (this.strict) throw new IdentityConfigurationError('RawNode Access is not bound.');
      return { synchronized: false, reason: 'unbound' };
    }
    if (typeof this.service.synchronizeActor === 'function') return this.service.synchronizeActor({ actorId, organizationId, roles, permissions });
    let operations = 0;
    for (const role of roles || []) {
      for (const name of ['assignRole', 'attachRole']) if (typeof this.service[name] === 'function') { await this.service[name](actorId, role, { organizationId }); operations += 1; break; }
    }
    for (const permission of permissions || []) {
      for (const name of ['grantPermission', 'allow']) if (typeof this.service[name] === 'function') { await this.service[name](actorId, permission, { organizationId }); operations += 1; break; }
    }
    if (!operations && this.strict) throw new IdentityConfigurationError('RawNode Access is bound but exposes no supported role/permission synchronization contract.');
    return { synchronized: operations > 0, operations };
  }

  diagnostics() { return { bound: Boolean(this.service), strict: this.strict }; }
}
