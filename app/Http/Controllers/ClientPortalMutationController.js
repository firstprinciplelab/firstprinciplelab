'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import { input, routeParam } from '#app/Studio/Http/studioRequest.js';

const REDIRECT_SECTIONS = Object.freeze({
  message: 'messages',
  review: 'reviews',
  approval: 'approvals',
  support: 'support',
});

export default class ClientPortalMutationController extends Controller {
  async create(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const action = String(routeParam(req, 'action') || '').toLowerCase();
    if (!REDIRECT_SECTIONS[action]) {
      return this.redirectResult(`/portal/engagements/${encodeURIComponent(engagementId)}`, 303);
    }

    const values = await input(req);
    const expectedVersion = Number(values.expectedVersion);
    const engagement = await runtime.engagementService.getEngagement(engagementId);

    runtime.clientCsrf.verify(values._token || values.csrf, {
      purpose: `client:${action}`,
      actorId: req.studioActor.id,
      sessionId: req.studioActor.sessionId,
      organizationId: req.studioActor.organizationId,
      resourceId: engagement.id,
      version: expectedVersion,
    });

    await runtime.clientPortal.performAction(engagement.id, action, {
      title: values.title || action,
      body: values.body || values.message || values.reason || '',
      reason: values.reason || values.body || '',
      status: values.status || 'ACTIVE',
      decision: values.decision || null,
      deliverableId: values.deliverableId || null,
      milestoneId: values.milestoneId || null,
      expectedVersion,
      idempotencyKey: values.idempotencyKey,
      correlationId: values.correlationId || null,
    }, req.studioActor);

    return this.redirectResult(
      `/portal/engagements/${encodeURIComponent(engagement.id)}/${REDIRECT_SECTIONS[action]}`,
      303,
    );
  }
}
