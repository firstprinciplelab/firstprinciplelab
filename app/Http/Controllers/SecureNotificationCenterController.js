'use strict';

import NotificationCenterController from '#controllers/NotificationCenterController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { AuthenticationRequiredError } from '#app/Identity/Errors/IdentityErrors.js';
import { attachInstitutionalActor, requestPath } from '#app/Identity/Http/identityRequest.js';

export default class SecureNotificationCenterController extends NotificationCenterController {
  async guard(req) {
    const runtime = await getInstitutionalRuntime({ request: req });
    try {
      const actor = await runtime.identity.resolveActor(req);
      await runtime.identity.authorize(actor, 'workspace.access');
      attachInstitutionalActor(req, actor);
      return { runtime, actor };
    } catch (error) {
      if (error instanceof AuthenticationRequiredError) {
        return { redirect: this.redirectResult(`/sign-in?return=${encodeURIComponent(requestPath(req))}`, 302) };
      }
      throw error;
    }
  }
  async index(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.index(req, ...rest); }
  async markRead(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.markRead(req, ...rest); }
  async markAllRead(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.markAllRead(req, ...rest); }
  async preferences(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.preferences(req, ...rest); }
}
