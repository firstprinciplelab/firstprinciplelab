'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import { input, routeParam } from '#app/Studio/Http/studioRequest.js';

const ACTION_TYPES = Object.freeze({
  message: 'CLIENT_MESSAGE',
  review: 'CLIENT_REVIEW',
  approval: 'CLIENT_APPROVAL',
  support: 'SUPPORT_CASE',
});

export default class ClientPortalMutationController extends Controller {
  async create(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const action = String(routeParam(req, 'action') || '');
    const type = ACTION_TYPES[action];
    if (!type) return this.redirectResult(`/portal/engagements/${engagementId}`, 303);

    const engagement = await runtime.engagementService.getEngagement(engagementId);
    const values = await input(req);
    runtime.clientCsrf.verify(values._token || values.csrf, {
      purpose: `client:${action}`,
      actorId: req.studioActor.id,
      sessionId: req.studioActor.sessionId,
      organizationId: req.studioActor.organizationId,
      resourceId: engagement.id,
      version: engagement.version,
    });

    await runtime.clientPortal.createClientRecord(engagement.id, {
      type,
      title: values.title || action,
      body: values.body || values.message || values.reason || '',
      status: values.status || 'ACTIVE',
      data: {
        decision: values.decision || null,
        deliverableId: values.deliverableId || null,
        milestoneId: values.milestoneId || null,
      },
    }, req.studioActor);

    return this.redirectResult(
      `/portal/engagements/${encodeURIComponent(engagement.id)}/${action === 'message' ? 'messages' : `${action}s`}`,
      303,
    );
  }
}
