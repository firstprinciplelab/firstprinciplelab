'use strict';

import { WorkflowAuthorizationError } from '#app/Workflow/Errors/WorkflowErrors.js';

const SEPARATION_TRANSITIONS = new Set([
  'approve_release',
  'release',
  'deprecate',
  'supersede',
]);

export class RawNodeReleaseWorkflowPolicy {
  constructor(options = {}) {
    this.production = options.production === true;
    this.allowDevelopmentSeparationOverride =
      options.allowDevelopmentSeparationOverride === true
      && !this.production;
  }

  authorize({ actor, transition, instance, subject }) {
    actor?.assertAuthenticated?.();
    if (!actor) throw new WorkflowAuthorizationError('A workflow actor is required.');

    const roleAllowed = !transition.roles.length
      || transition.roles.some((role) => actor.hasRole(role));
    const permissionAllowed = !transition.permission
      || actor.can(transition.permission);

    if (!roleAllowed || !permissionAllowed) {
      throw new WorkflowAuthorizationError(
        `Actor '${actor.id}' cannot execute '${transition.id}'.`,
        {
          details: {
            transition: transition.id,
            roles: transition.roles,
            permission: transition.permission,
          },
        },
      );
    }

    if (SEPARATION_TRANSITIONS.has(transition.id)) {
      const maintainerId = String(
        instance.authorId || subject?.maintainerId || '',
      );
      const sameActor = maintainerId && maintainerId === String(actor.id);
      const governedOverride = Boolean(
        actor.separationOfDutyOverride
        || actor.governanceException?.id,
      );
      const developmentOverride = this.allowDevelopmentSeparationOverride
        && actor.hasRole('workflow.administrator');

      if (sameActor && !governedOverride && !developmentOverride) {
        throw new WorkflowAuthorizationError(
          'Release approval and release issuance require separation from the primary maintainer.',
          {
            code: 'RAWNODE_RELEASE_SEPARATION_OF_DUTY_REQUIRED',
            details: {
              maintainerId,
              actorId: actor.id,
              transition: transition.id,
            },
          },
        );
      }
    }

    return true;
  }
}

export default RawNodeReleaseWorkflowPolicy;
