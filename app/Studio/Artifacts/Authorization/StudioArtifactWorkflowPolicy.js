'use strict';

import { WorkflowAuthorizationError } from '#app/Workflow/Errors/WorkflowErrors.js';

const TECHNICAL_TRANSITIONS = new Set([
  'receive_content', 'validate_type', 'verify_integrity', 'complete_security_scan',
  'classify', 'submit_internal_review',
]);
const SEPARATED_TRANSITIONS = new Set([
  'approve_internal_review', 'publish_to_client', 'delete',
]);

export class StudioArtifactWorkflowPolicy {
  authorize({ actor, transition, subject }) {
    actor?.assertAuthenticated?.();
    if (!actor?.id) throw new WorkflowAuthorizationError('A file workflow actor is required.');

    const system = actor.hasRole?.('file.system');
    if (TECHNICAL_TRANSITIONS.has(transition.id) && system) return true;

    const roleAllowed = !transition.roles.length
      || transition.roles.some((role) => actor.hasRole?.(role));
    const permissionAllowed = transition.id === 'request_revision'
      ? Boolean(
        actor.can?.('studio.artifacts.revision.request')
        || actor.can?.('client.artifacts.revision.request')
        || actor.can?.('client.artifacts.acknowledge'),
      )
      : (!transition.permission || actor.can?.(transition.permission));
    if (!roleAllowed || !permissionAllowed) {
      throw new WorkflowAuthorizationError(
        `Actor '${actor.id}' cannot execute '${transition.id}'.`,
        { details: { roles: transition.roles, permission: transition.permission } },
      );
    }

    const clientTransition = ['acknowledge', 'request_revision'].includes(transition.id)
      && String(actor.organizationId) === String(subject?.asset?.clientOrganizationId || '');
    if (clientTransition) {
      if (!subject?.actorGrant) {
        throw new WorkflowAuthorizationError(
          'The client actor has no active grant for this file.',
        );
      }
    } else if (String(actor.organizationId) !== String(subject?.asset?.organizationId || '')) {
      throw new WorkflowAuthorizationError('Studio file authority is organization-bound.');
    }

    if (
      SEPARATED_TRANSITIONS.has(transition.id)
      && String(subject?.version?.createdBy || '') === String(actor.id)
    ) {
      const exception = actor.governanceException;
      const validException = Boolean(
        exception
        && String(exception.transitionId || exception.transition) === transition.id
        && String(exception.resourceId || exception.instanceId || '')
          === String(subject?.version?.workflowInstanceId || '')
        && (!exception.revision || String(exception.revision) === String(subject?.version?.id || ''))
      );
      if (!validException) {
        throw new WorkflowAuthorizationError(
          'Artifact review and release require separation from the uploader.',
          { code: 'FILE_SEPARATION_OF_DUTY_REQUIRED' },
        );
      }
    }
    return true;
  }
}

export default StudioArtifactWorkflowPolicy;
