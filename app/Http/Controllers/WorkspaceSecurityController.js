'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import IdentityCsrf from '#app/Identity/Security/IdentityCsrf.js';
import { requestInput } from '#app/Identity/Http/identityRequest.js';

export default class WorkspaceSecurityController extends Controller {
  async index(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const actor = await runtime.identity.resolveActor(req);
    await runtime.identity.authorize(actor, 'workspace.security.read');
    const sessions = await runtime.identity.listSessions(actor);
    const csrf = await new IdentityCsrf({ session: runtime.session }).issue(req);
    return this.viewResult('workspace.security.index', { title: 'Account security — First Principle Lab', actor, sessions, csrf });
  }

  async revokeSession(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    const actor = await runtime.identity.resolveActor(req);
    const input = await requestInput(req);
    await new IdentityCsrf({ session: runtime.session }).verify(req, input._csrf);
    await runtime.identity.revokeSession(actor, String(req?.params?.session || input.sessionId || ''), String(input.reason || 'USER_REQUEST'));
    return this.redirectResult('/workspace/security', 303);
  }
}
