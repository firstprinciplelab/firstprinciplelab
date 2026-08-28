'use strict';

import RawNodeReleaseWorkflowController from '#controllers/RawNodeReleaseWorkflowController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { AuthenticationRequiredError } from '#app/Identity/Errors/IdentityErrors.js';
import { requestInput, attachInstitutionalActor, requestPath } from '#app/Identity/Http/identityRequest.js';

const HIGH_RISK = new Set([
  'approve_release',
  'release',
  'classify_stable',
  'classify_improvement_required',
  'deprecate',
  'supersede',
]);

export default class SecureRawNodeReleaseWorkflowController extends RawNodeReleaseWorkflowController {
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
    await runtime.identity.authorize(actor, 'technology.release.transition');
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
