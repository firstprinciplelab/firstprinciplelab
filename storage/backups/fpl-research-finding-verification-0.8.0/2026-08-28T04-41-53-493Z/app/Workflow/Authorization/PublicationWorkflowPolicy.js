'use strict';

import { WorkflowAuthorizationError } from '../Errors/WorkflowErrors.js';

export class PublicationWorkflowPolicy {
  constructor(options = {}) {
    this.production = options.production === true;
    this.allowDevelopmentSeparationOverride =
      options.allowDevelopmentSeparationOverride === true
      && !this.production;
  }

  authorize({ actor, transition, instance, subject }) {
    actor?.assertAuthenticated?.();

    if (!actor) {
      throw new WorkflowAuthorizationError(
        'A workflow actor is required.',
      );
    }

    const roleAllowed =
      !transition.roles.length
      || transition.roles.some((role) => actor.hasRole(role));

    const permissionAllowed =
      !transition.permission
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

    if (['approve_publication', 'publish'].includes(transition.id)) {
      const authorId = String(
        instance.authorId || subject?.authorId || '',
      );
      const sameActor =
        authorId
        && authorId === String(actor.id);

      if (
        sameActor
        && !(
          this.allowDevelopmentSeparationOverride
          && actor.hasRole('workflow.administrator')
        )
      ) {
        throw new WorkflowAuthorizationError(
          'Publication approval and publication require separation from the author.',
          {
            code: 'WORKFLOW_SEPARATION_OF_DUTY_REQUIRED',
            details: {
              authorId,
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

export default PublicationWorkflowPolicy;
