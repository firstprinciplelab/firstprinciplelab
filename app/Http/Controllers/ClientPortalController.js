'use strict';

import { randomUUID } from 'node:crypto';
import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import { routeParam } from '#app/Studio/Http/studioRequest.js';

const SECTIONS = new Set([
  'overview', 'milestones', 'deliverables', 'files', 'messages',
  'reviews', 'approvals', 'deployment', 'support', 'history',
]);

function actionForSection(section) {
  if (section === 'messages') return 'message';
  if (section === 'reviews') return 'review';
  if (section === 'approvals') return 'approval';
  if (section === 'support') return 'support';
  return null;
}

function actionModel(runtime, actor, engagement, section) {
  const action = actionForSection(section);
  if (!action) return null;
  const idempotencyKey = `client-${action}-${randomUUID()}`;
  const token = runtime.clientCsrf.issue({
    purpose: `client:${action}`,
    actorId: actor.id,
    sessionId: actor.sessionId,
    organizationId: actor.organizationId,
    resourceId: engagement.id,
    version: engagement.version,
  });
  return Object.freeze({
    action,
    token,
    idempotencyKey,
    expectedVersion: engagement.version,
    decisions: action === 'review'
      ? ['COMMENT', 'CHANGES_REQUESTED', 'ACCEPTED']
      : action === 'approval'
        ? ['APPROVED', 'CHANGES_REQUESTED']
        : [],
  });
}

export default class ClientPortalController extends Controller {
  async index(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagements = await runtime.clientPortal.list(req.studioActor);
    return this.viewResult('portal.index', {
      title: 'Client Portal — First Principle Lab',
      actor: req.studioActor,
      engagements,
    });
  }

  async show(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const projection = await runtime.clientPortal.show(engagementId, req.studioActor);
    return this.viewResult('portal.engagements.show', {
      title: `${projection.engagement.title} — Client Portal`,
      actor: req.studioActor,
      activeSection: 'overview',
      clientAction: null,
      projection,
    });
  }

  async section(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const requested = String(routeParam(req, 'section') || 'overview');
    const activeSection = SECTIONS.has(requested) ? requested : 'overview';
    const projection = await runtime.clientPortal.show(engagementId, req.studioActor);
    return this.viewResult('portal.engagements.show', {
      title: `${projection.engagement.title} — Client Portal`,
      actor: req.studioActor,
      activeSection,
      clientAction: actionModel(runtime, req.studioActor, projection.engagement, activeSection),
      projection,
    });
  }
}
