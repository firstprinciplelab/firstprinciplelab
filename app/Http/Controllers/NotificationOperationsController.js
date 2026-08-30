'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getNotificationRuntime } from '#app/Notifications/Runtime/NotificationRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import { requestInput } from '#app/Identity/Http/identityRequest.js';
import { notificationHttpStatus } from '#app/Notifications/Errors/NotificationErrors.js';

export default class NotificationOperationsController extends Controller {
  async index(req) {
    try {
      const { runtime, actor } = await this.context(req);
      const operations = await runtime.operations.overview(actor);
      return this.viewResult('workspace.notifications.operations', {
        title: 'Notification Operations — First Principle Lab',
        description: 'Notification worker health, queue depth, latency, retention, and governed dead-letter operations.',
        bodyClass: 'fpl-workspace-page fpl-notification-operations',
        robots: 'noindex, nofollow',
        actor,
        operations,
      });
    } catch (error) { return this.errorResult(error); }
  }

  async deadLetters(req) {
    try {
      const { runtime, actor } = await this.context(req);
      const source = String(req?.query?.source || '').trim() || null;
      const records = await runtime.operations.listDeadLetters(actor, {
        source,
        limit: runtime.config.workspace.deadLetterPageSize,
      });
      return this.viewResult('workspace.notifications.dead-letters', {
        title: 'Notification Dead Letters — First Principle Lab',
        description: 'Governed dead-letter inspection and replay.',
        bodyClass: 'fpl-workspace-page fpl-notification-dead-letters',
        robots: 'noindex, nofollow',
        actor,
        source,
        records,
      });
    } catch (error) { return this.errorResult(error); }
  }

  async deadLetter(req) {
    try {
      const { runtime, actor } = await this.context(req);
      const source = String(req?.params?.source || '');
      const recordId = String(req?.params?.record || '');
      const detail = await runtime.operations.deadLetter(actor, source, recordId);
      return this.viewResult('workspace.notifications.dead-letter', {
        title: `Dead Letter ${recordId} — First Principle Lab`,
        description: 'Sanitized dead-letter evidence and governed replay.',
        bodyClass: 'fpl-workspace-page fpl-notification-dead-letter',
        robots: 'noindex, nofollow',
        actor,
        detail,
      });
    } catch (error) { return this.errorResult(error); }
  }

  async health(req) {
    try {
      const { runtime, actor } = await this.context(req);
      return this.jsonResult(await runtime.operations.health(actor));
    } catch (error) {
      return this.jsonResult({
        ok: false,
        error: {
          code: error?.code || 'NOTIFICATION_OPERATIONS_ERROR',
          message: error?.message || 'Notification worker health could not be resolved.',
        },
      }, notificationHttpStatus(error));
    }
  }

  async replay(req) {
    try {
      const { runtime, actor } = await this.context(req);
      const input = await operationInput(req);
      await runtime.operations.replay(actor, {
        source: String(req?.params?.source || input.source || ''),
        recordId: String(req?.params?.record || input.recordId || ''),
        reason: input.reason,
        expectedUpdatedAt: input.expectedUpdatedAt,
        csrf: input._csrf,
        requestId: req?.requestId || req?.id || null,
        correlationId: req?.correlationId || null,
      });
      return this.redirectResult('/workspace/notifications/dead-letters', 303);
    } catch (error) { return this.errorResult(error); }
  }

  async retention(req) {
    try {
      const { runtime, actor } = await this.context(req);
      const input = await operationInput(req);
      await runtime.operations.runRetention(actor, {
        apply: input.apply === true || input.apply === 'true' || input.apply === '1' || input.apply === 'on',
        reason: input.reason,
        csrf: input._csrf,
      });
      return this.redirectResult('/workspace/notifications/operations', 303);
    } catch (error) { return this.errorResult(error); }
  }

  async context(req) {
    const runtime = await getNotificationRuntime({ request: req });
    const actor = await resolveWorkflowActor(req, runtime.publication.config);
    return { runtime, actor };
  }

  errorResult(error) {
    const status = notificationHttpStatus(error);
    const supported = new Set([401, 403, 404, 409, 419, 422]);
    const selected = supported.has(status) ? status : 500;
    return this.viewResult(`workspace.errors.${selected}`, {
      title: `${selected} — Notification Operations`,
      description: error?.message || 'The notification operation could not be completed.',
      bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
      robots: 'noindex, nofollow',
      error: {
        name: error?.name || 'NotificationError',
        code: error?.code || 'NOTIFICATION_OPERATIONS_ERROR',
        message: error?.message || 'The notification operation could not be completed.',
        details: error?.details || {},
      },
    }, selected);
  }
}

async function operationInput(req) {
  if (req?.__fplNotificationOperationInput) return req.__fplNotificationOperationInput;
  const input = await requestInput(req);
  try { req.__fplNotificationOperationInput = input; } catch {}
  return input;
}
