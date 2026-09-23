'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { randomUUID } from 'node:crypto';
import { getFileRuntime } from '#app/Files/Runtime/FileRuntime.js';
import { requestInput, param } from '#app/Files/Http/fileRequest.js';

export default class StudioHandoffController extends Controller {
  async index(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    const [handoffs, files] = await Promise.all([
      runtime.repository.listHandoffs({ engagementId }),
      runtime.artifacts.listInternal(engagementId, req.fileActor),
    ]);
    return this.viewResult('workspace.studio.files.handoffs', {
      title: 'Studio Handoff Packages — First Principle Lab',
      actor: req.fileActor, engagementId, handoffs, files,
      csrf: runtime.csrf.issue({
        purpose: 'file:handoff.request', actorId: req.fileActor.id,
        sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
        resourceId: engagementId, version: 0,
      }),
      idempotencyKey: randomUUID(),
    });
  }

  async request(req) {
    const runtime = await getFileRuntime();
    const engagementId = param(req, 'engagement');
    const values = await requestInput(req);
    runtime.csrf.verify(values._token || values.csrf, {
      purpose: 'file:handoff.request', actorId: req.fileActor.id,
      sessionId: req.fileActor.sessionId, organizationId: req.fileActor.organizationId,
      resourceId: engagementId, version: 0,
    });
    await runtime.handoffs.request(engagementId, {
      sourceVersionIds: Array.isArray(values.sourceVersionIds)
        ? values.sourceVersionIds
        : values.sourceVersionIds ? [values.sourceVersionIds] : [],
      idempotencyKey: values.idempotencyKey,
    }, req.fileActor);
    return this.redirectResult(`/workspace/studio/engagements/${encodeURIComponent(engagementId)}/handoffs`, 303);
  }
}
