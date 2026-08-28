'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getNotificationRuntime } from '#app/Notifications/Runtime/NotificationRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import { requestInput } from '#app/Identity/Http/identityRequest.js';
import { notificationHttpStatus } from '#app/Notifications/Errors/NotificationErrors.js';

export default class NotificationCenterController extends Controller {
  async index(req) {
    try {
      const runtime = await getNotificationRuntime({ request: req });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const center = await runtime.service.center(actor);
      return this.viewResult('workspace.notifications.index', {
        title: 'Notifications — First Principle Lab',
        description: 'Role-aware institutional notifications and delivery preferences.',
        bodyClass: 'fpl-workspace-page fpl-notification-center',
        robots: 'noindex, nofollow',
        actor,
        center,
        runtime: await runtime.snapshot(),
      });
    } catch (error) { return this.errorResult(error); }
  }

  async markRead(req) {
    try {
      const runtime = await getNotificationRuntime({ request: req });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const input = await requestInput(req);
      const id = String(req?.params?.notification || input.notificationId || '');
      await runtime.service.markRead(actor, id, input._csrf);
      return this.redirectResult('/workspace/notifications', 303);
    } catch (error) { return this.errorResult(error); }
  }

  async markAllRead(req) {
    try {
      const runtime = await getNotificationRuntime({ request: req });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const input = await requestInput(req);
      await runtime.service.markAllRead(actor, input._csrf);
      return this.redirectResult('/workspace/notifications', 303);
    } catch (error) { return this.errorResult(error); }
  }

  async preferences(req) {
    try {
      const runtime = await getNotificationRuntime({ request: req });
      const actor = await resolveWorkflowActor(req, runtime.publication.config);
      const input = await requestInput(req);
      await runtime.service.updatePreferences(actor, input, input._csrf);
      return this.redirectResult('/workspace/notifications', 303);
    } catch (error) { return this.errorResult(error); }
  }

  errorResult(error) {
    const status = notificationHttpStatus(error);
    const supported = new Set([401, 403, 404, 409, 419, 422]);
    const selected = supported.has(status) ? status : 500;
    return this.viewResult(`workspace.errors.${selected}`, {
      title: `${selected} — Notifications`,
      description: error?.message || 'The notification request could not be completed.',
      bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
      robots: 'noindex, nofollow',
      error: {
        name: error?.name || 'NotificationError',
        code: error?.code || 'NOTIFICATION_ERROR',
        message: error?.message || 'The notification request could not be completed.',
        details: error?.details || {},
      },
    }, selected);
  }
}
