'use strict';

import ResearchWorkflowController from '#controllers/ResearchWorkflowController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { AuthenticationRequiredError } from '#app/Identity/Errors/IdentityErrors.js';
import { requestInput, attachInstitutionalActor, requestPath } from '#app/Identity/Http/identityRequest.js';

const HIGH_RISK = new Set([
  'classify_verified',
  'classify_inconclusive',
  'classify_refuted',
  'route_to_publication',
  'supersede',
]);

export default class SecureResearchWorkflowController extends ResearchWorkflowController {
  async transition(req, ...rest) {
    const runtime = await getInstitutionalRuntime({ request: req });
    let actor;
    try { actor = await runtime.identity.resolveActor(req); }
    catch (error) {
      if (error instanceof AuthenticationRequiredError) {
        return this.redirectResult(`/sign-in?return=${encodeURIComponent(requestPath(req))}`, 302);
      }
      throw error;
    }
    await runtime.identity.authorize(actor, 'research.project.transition');
    await runtime.identity.authorize(actor, 'workflow.transition.execute');
    const input = await requestInput(req);
    const transition = String(input.transition || req?.params?.transition || '');
    let governanceException = null;
    if (HIGH_RISK.has(transition)) {
      runtime.identity.requireRecentAuthentication(actor);
      if (input.governanceExceptionId) {
        governanceException = await runtime.identity.consumeGovernanceException(actor, input.governanceExceptionId, {
          instanceId: String(input.instanceId || req?.params?.instance || ''),
          transition,
          subjectRevisionId: String(input.subjectRevisionId || ''),
        });
      }
    }
    attachInstitutionalActor(req, Object.freeze({
      ...actor,
      governanceException,
      separationOfDutyOverride: Boolean(governanceException),
      allowSeparationOfDutyOverride: Boolean(governanceException),
    }), governanceException);
    return super.transition(req, ...rest);
  }
}
