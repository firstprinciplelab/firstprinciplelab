'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import IdentityCsrf from '#app/Identity/Security/IdentityCsrf.js';
import { requestInput } from '#app/Identity/Http/identityRequest.js';

export default class GovernanceExceptionController extends Controller {
  async issue(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const actor = await runtime.identity.resolveActor(req);
    const input = await requestInput(req);
    await new IdentityCsrf({ session: runtime.session }).verify(req, input._csrf);
    const exception = await runtime.identity.issueGovernanceException(actor, {
      instanceId: String(input.instanceId || ''), transition: String(input.transition || ''),
      subjectRevisionId: String(input.subjectRevisionId || ''), reason: String(input.reason || ''),
    });
    const target = String(input.returnTo || '/workspace');
    const join = target.includes('?') ? '&' : '?';
    return this.redirectResult(`${target}${join}governanceExceptionId=${encodeURIComponent(exception.id)}`, 303);
  }
}
