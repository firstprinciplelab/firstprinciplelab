'use strict';

import NotificationOperationsController from '#controllers/NotificationOperationsController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { AuthenticationRequiredError } from '#app/Identity/Errors/IdentityErrors.js';
import { attachInstitutionalActor, requestInput, requestPath } from '#app/Identity/Http/identityRequest.js';

export default class SecureNotificationOperationsController extends NotificationOperationsController {
  async guard(req, permission, options = {}) {
    const runtime = await getInstitutionalRuntime({ request: req });
    try {
      const actor = await runtime.identity.resolveActor(req);
      await runtime.identity.authorize(actor, 'workspace.access');
      await runtime.identity.authorize(actor, permission);
      if (options.recent === true) runtime.identity.requireRecentAuthentication(actor);
      attachInstitutionalActor(req, actor);
      if (options.input === true) {
        const input = await requestInput(req);
        try { req.__fplNotificationOperationInput = input; } catch {}
      }
      return { runtime, actor };
    } catch (error) {
      if (error instanceof AuthenticationRequiredError) {
        return { redirect: this.redirectResult(`/sign-in?return=${encodeURIComponent(requestPath(req))}`, 302) };
      }
      throw error;
    }
  }

  async index(req, ...rest) {
    const guard = await this.guard(req, 'notifications.operations.read');
    return guard.redirect ?? super.index(req, ...rest);
  }
  async deadLetters(req, ...rest) {
    const guard = await this.guard(req, 'notifications.dead-letter.read');
    return guard.redirect ?? super.deadLetters(req, ...rest);
  }
  async deadLetter(req, ...rest) {
    const guard = await this.guard(req, 'notifications.dead-letter.read');
    return guard.redirect ?? super.deadLetter(req, ...rest);
  }
  async health(req, ...rest) {
    const guard = await this.guard(req, 'notifications.worker.health');
    return guard.redirect ?? super.health(req, ...rest);
  }
  async replay(req, ...rest) {
    const guard = await this.guard(req, 'notifications.dead-letter.replay', { recent: true, input: true });
    return guard.redirect ?? super.replay(req, ...rest);
  }
  async retention(req, ...rest) {
    const guard = await this.guard(req, 'notifications.outbox.maintain', { recent: true, input: true });
    return guard.redirect ?? super.retention(req, ...rest);
  }
}
