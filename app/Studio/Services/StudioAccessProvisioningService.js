'use strict';

import { STUDIO_ROLES, expandStudioPermissions, isKnownStudioRole } from '../Authorization/StudioAccess.js';
import { StudioValidationError } from '../Errors/StudioErrors.js';

export class StudioAccessProvisioningService {
  constructor(options = {}) {
    this.identity = options.identity || null;
    this.access = options.access || null;
  }

  async provisionMembership({ membership, roles }) {
    const selected = [...new Set((roles || []).map(String))];
    for (const role of selected) {
      if (!isKnownStudioRole(role)) throw new StudioValidationError(`Unknown Studio role: ${role}`);
    }
    const permissions = expandStudioPermissions(selected);

    if (typeof this.identity?.updateMembershipAuthority === 'function') {
      await this.identity.updateMembershipAuthority(membership.id, {
        roles: selected,
        permissions,
      });
    } else if (typeof this.identity?.repository?.updateMembership === 'function') {
      await this.identity.repository.updateMembership(membership.id, membership.version, {
        roles: selected,
        permissions,
      });
    }

    if (this.access) {
      for (const method of ['syncMembership', 'synchronize', 'grant']) {
        if (typeof this.access[method] === 'function') {
          await this.access[method]({
            membershipId: membership.id,
            accountId: membership.accountId,
            organizationId: membership.organizationId,
            roles: selected,
            permissions,
          });
          break;
        }
      }
    }

    return Object.freeze({ roles: selected, permissions });
  }

  catalogue() {
    return Object.freeze({ roles: STUDIO_ROLES });
  }
}

export default StudioAccessProvisioningService;
