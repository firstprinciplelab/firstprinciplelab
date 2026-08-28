'use strict';

import { AuthorizationDeniedError, IdentityConfigurationError } from '../Errors/IdentityErrors.js';

const HIGH_RISK = new Set(['approve', 'publish', 'approve_publication', 'publish_approved_revision']);

async function call(target, names, ...args) {
  for (const name of names) if (typeof target?.[name] === 'function') return target[name](...args);
  throw new IdentityConfigurationError(`Workflow service does not expose any of: ${names.join(', ')}`);
}

export default class InstitutionalWorkflowGateway {
  constructor({ identity, workflow }) { this.identity = identity; this.workflow = workflow; }

  service() { return this.workflow?.applicationService ?? this.workflow?.service ?? this.workflow; }

  async workQueue(actor) {
    await this.identity.authorize(actor, 'workspace.access');
    return call(this.service(), ['workQueue', 'getWorkQueue', 'queue'], actor);
  }

  async publicationWorkspace(actor, subjectId, section = 'overview') {
    await this.identity.authorize(actor, 'workflow.instance.read', { type: 'publication', id: subjectId });
    return call(this.service(), ['publicationWorkspace', 'getPublicationWorkspace', 'workspace'], { actor, subjectId, section });
  }

  async transition(actor, command) {
    await this.identity.authorize(actor, 'workflow.transition.execute', { type: 'workflow-instance', id: command.instanceId });
    let exception = null;
    if (HIGH_RISK.has(command.transition)) {
      this.identity.requireRecentAuthentication(actor);
      if (command.governanceExceptionId) {
        exception = await this.identity.consumeGovernanceException(actor, command.governanceExceptionId, {
          instanceId: command.instanceId,
          transition: command.transition,
          subjectRevisionId: command.subjectRevisionId,
        });
      } else if (command.requiresOwnerException) {
        throw new AuthorizationDeniedError('This high-risk transition requires an explicit governance exception.');
      }
    }
    const workflowActor = Object.freeze({ ...actor, governanceException: exception ? { id: exception.id, reason: exception.reason } : null });
    const result = await call(this.service(), ['transition', 'executeTransition', 'execute'], { ...command, actor: workflowActor });
    await this.identity.audit.append({
      type: 'workflow.transition.integrated', actorId: actor.id, organizationId: actor.organizationId,
      subjectType: 'workflow-instance', subjectId: command.instanceId,
      requestId: command.requestId, correlationId: command.correlationId,
      details: { transition: command.transition, resultState: result?.instance?.state ?? result?.state ?? null, governanceExceptionId: exception?.id ?? null },
    });
    return result;
  }
}
