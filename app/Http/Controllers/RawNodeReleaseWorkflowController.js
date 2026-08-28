'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getRawNodeReleaseWorkflowRuntime } from '#app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseWorkflowRuntime.js';
import { resolveWorkflowActor } from '#app/Workflow/Authorization/WorkflowActor.js';
import { requestHeader, requestId, requestInput, requestParam } from '#app/Workflow/Http/workflowRequest.js';
import { idempotencyKey as createIdempotencyKey } from '#app/Workflow/Support/ids.js';
import { workflowHttpStatus } from '#app/Workflow/Errors/WorkflowErrors.js';

export default class RawNodeReleaseWorkflowController extends Controller {
  async transition(req) {
    try {
      const runtime = getRawNodeReleaseWorkflowRuntime();
      const actor = await resolveWorkflowActor(req, runtime.config);
      const input = await requestInput(req);
      const instanceId = String(requestParam(req, 'instance'));
      const transitionId = String(requestParam(req, 'transition'));
      const expectedVersion = Number(input.expectedVersion ?? input.expected_version ?? input.version);
      const idempotencyKey = String(
        input.idempotencyKey
        ?? input.idempotency_key
        ?? requestHeader(req, 'idempotency-key')
        ?? createIdempotencyKey('rawnode-release-workflow-http'),
      );
      const csrfToken = String(input._workflow_csrf ?? input.csrfToken ?? input._token ?? '');
      const reason = String(input.reason || input.comment || '').trim();
      const correlationId = String(requestHeader(req, 'x-correlation-id') || requestId(req));
      const result = await runtime.service.transition({
        instanceId, transitionId, expectedVersion, idempotencyKey, csrfToken,
        actor, reason, payload: input, requestId: requestId(req), correlationId,
      });
      const subject = await runtime.subjectProvider(result.instance.subjectId);
      const location = `/workspace/rawnode/releases/${encodeURIComponent(subject.version)}/workflow`
        + `?transition=${encodeURIComponent(transitionId)}`
        + `&version=${encodeURIComponent(result.instance.version)}`;
      return this.redirectResult(location, 303);
    } catch (error) {
      const status = workflowHttpStatus(error);
      const supported = new Set([401, 403, 404, 409, 419, 422]);
      const selected = supported.has(status) ? status : 500;
      return this.viewResult(`workspace.errors.${selected}`, {
        title: `${selected} — RawNode Release Workflow`,
        description: error?.message || 'The RawNode release workflow transition failed.',
        bodyClass: 'fpl-workspace-page fpl-workspace-page--error',
        robots: 'noindex, nofollow',
        error: {
          name: error?.name || 'WorkflowError',
          code: error?.code || 'RAWNODE_RELEASE_WORKFLOW_ERROR',
          message: error?.message || 'The RawNode release workflow transition failed.',
          details: error?.details || {},
        },
      }, selected);
    }
  }
}
