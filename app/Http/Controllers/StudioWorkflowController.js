'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import { input, routeParam } from '#app/Studio/Http/studioRequest.js';

export default class StudioWorkflowController extends Controller {
  async transition(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const transitionId = routeParam(req, 'transition');
    const values = await input(req);
    const engagement = await runtime.engagementService.getEngagement(engagementId);

    runtime.studioCsrf.verify(values._token || values.csrf, {
      purpose: `studio:${transitionId}`,
      actorId: req.studioActor.id,
      sessionId: req.studioActor.sessionId,
      organizationId: req.studioActor.organizationId,
      resourceId: engagement.id,
      version: engagement.version,
    });

    await runtime.engagementService.transition(engagement.id, transitionId, {
      expectedVersion: values.expectedVersion,
      idempotencyKey: values.idempotencyKey,
      reason: values.reason,
      metadata: values.metadata,
    }, req.studioActor);

    return this.redirectResult(
      `/workspace/studio/engagements/${encodeURIComponent(engagement.id)}/workflow`,
      303,
    );
  }
}
