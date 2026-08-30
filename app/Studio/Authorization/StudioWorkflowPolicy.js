'use strict';

import { expandStudioPermissions } from './StudioAccess.js';
import { StudioAuthenticationError, StudioAuthorizationError } from '../Errors/StudioErrors.js';

export class StudioWorkflowPolicy {
  assert(actor, transition, engagement) {
    if (!actor?.authenticated || !actor?.id) throw new StudioAuthenticationError();

    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    const permissions = expandStudioPermissions(roles, actor.permissions || []);
    const required = transition?.permission;
    const actorSide = transition?.actorSide || 'INTERNAL';

    if (actorSide === 'CLIENT') {
      if (actor.organizationId !== engagement.clientOrganizationId) {
        throw new StudioAuthorizationError('The client actor does not belong to this engagement.');
      }
    } else if (actor.organizationId !== engagement.organizationId) {
      throw new StudioAuthorizationError('The actor does not belong to the Studio organization.');
    }

    if (required && !permissions.includes(required)) {
      throw new StudioAuthorizationError(`Missing required permission: ${required}`);
    }

    return Object.freeze({ allowed: true, permission: required || null });
  }
}

export default StudioWorkflowPolicy;
