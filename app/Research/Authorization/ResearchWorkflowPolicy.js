'use strict';

import { WorkflowAuthorizationError } from '#app/Workflow/Errors/WorkflowErrors.js';

const SEPARATION_TRANSITIONS = new Set([
  'classify_verified',
  'classify_inconclusive',
  'classify_refuted',
  'route_to_publication',
]);

export class ResearchWorkflowPolicy {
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
      const researcherId = String(
        instance.authorId || subject?.authorId || '',
      );
      const sameActor = researcherId && researcherId === String(actor.id);
      const governedOverride = Boolean(
        actor.separationOfDutyOverride
        || actor.governanceException?.id,
      );
      const developmentOverride = this.allowDevelopmentSeparationOverride
        && actor.hasRole('workflow.administrator');

      if (sameActor && !governedOverride && !developmentOverride) {
        throw new WorkflowAuthorizationError(
          'Finding verification and public routing require separation from the primary researcher.',
          {
            code: 'RESEARCH_WORKFLOW_SEPARATION_OF_DUTY_REQUIRED',
            details: {
              researcherId,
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

export default ResearchWorkflowPolicy;
