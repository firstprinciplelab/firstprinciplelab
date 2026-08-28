'use strict';

import WorkspaceController from '#controllers/WorkspaceController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { AuthenticationRequiredError } from '#app/Identity/Errors/IdentityErrors.js';
import { attachInstitutionalActor, requestPath } from '#app/Identity/Http/identityRequest.js';

export default class SecureWorkspaceController extends WorkspaceController {
  async guard(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    try {
      const actor = await runtime.identity.resolveActor(req);
      await runtime.identity.authorize(actor, 'workspace.access');
      attachInstitutionalActor(req, actor);
      return { runtime, actor };
    } catch (error) {
      if (error instanceof AuthenticationRequiredError) return { redirect: this.redirectResult(`/sign-in?return=${encodeURIComponent(requestPath(req))}`, 302) };
      throw error;
    }
  }
  async index(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.index(req, ...rest); }
  async workQueue(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.workQueue(req, ...rest); }
  async publication(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.publication(req, ...rest); }
  async publicationSection(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.publicationSection(req, ...rest); }
}
