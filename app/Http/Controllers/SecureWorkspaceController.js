'use strict';

import WorkspaceController from '#controllers/WorkspaceController.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getNotificationRuntime } from '#app/Notifications/Runtime/NotificationRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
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

  async index(req) {
    const guard = await this.guard(req);
    if (guard.redirect) return guard.redirect;
    try {
      const runtime = await getNotificationRuntime({ request: req, institutional: guard.runtime });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const dashboard = await runtime.service.dashboard(actor);
      return this.viewResult('workspace.index', {
        title: 'Workspace — First Principle Lab',
        description: 'First Principle Lab authenticated institutional operations.',
        bodyClass: 'fpl-workspace-page', robots: 'noindex, nofollow',
        actor, dashboard, runtime: await runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async workQueue(req) {
    const guard = await this.guard(req);
    if (guard.redirect) return guard.redirect;
    try {
      const runtime = await getNotificationRuntime({ request: req, institutional: guard.runtime });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const queue = await runtime.queue.queue(actor);
      return this.viewResult('workspace.work-queue', {
        title: 'Work Queue — First Principle Lab',
        description: 'Unified role-aware work across Research, RawNode Technology, and Publications.',
        bodyClass: 'fpl-workspace-page', robots: 'noindex, nofollow',
        actor, queue, runtime: await runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async publication(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.publication(req, ...rest); }
  async publicationSection(req, ...rest) { const guard = await this.guard(req); return guard.redirect ?? super.publicationSection(req, ...rest); }
}
