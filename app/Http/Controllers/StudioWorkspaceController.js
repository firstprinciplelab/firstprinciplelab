'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import { routeParam } from '#app/Studio/Http/studioRequest.js';

const VALID_SECTIONS = new Set([
  'overview', 'discovery', 'requirements', 'architecture', 'risks', 'proposal',
  'agreement', 'engineering', 'quality', 'client-review', 'deployment',
  'support', 'retrospective', 'sanitization', 'workflow', 'history',
]);

export default class StudioWorkspaceController extends Controller {
  async index(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const actor = req.studioActor;
    const engagements = await runtime.engagementService.listForInstitution(actor.organizationId);
    return this.viewResult('workspace.studio.index', {
      title: 'Studio Operations — First Principle Lab',
      section: 'studio',
      actor,
      engagements,
      counts: { engagements: engagements.length },
    });
  }

  async workQueue(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const actor = req.studioActor;
    const engagements = await runtime.engagementService.listForInstitution(actor.organizationId);
    return this.viewResult('workspace.studio.work-queue', {
      title: 'Studio Work Queue — First Principle Lab',
      section: 'studio',
      actor,
      items: engagements.map((engagement) => ({
        id: engagement.id,
        title: engagement.title,
        state: engagement.state,
        url: `/workspace/studio/engagements/${encodeURIComponent(engagement.id)}`,
        updatedAt: engagement.updatedAt,
      })),
    });
  }

  async show(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const projection = await runtime.engagementService.workspace(engagementId);
    return this.viewResult('workspace.studio.engagements.show', {
      title: `${projection.engagement.title} — Studio`,
      section: 'studio',
      activeSection: 'overview',
      actor: req.studioActor,
      ...projection,
    });
  }

  async section(req) {
    const runtime = await getFirstPrincipleLabStudio();
    const engagementId = routeParam(req, 'engagement');
    const activeSection = String(routeParam(req, 'section') || 'overview');
    const normalized = VALID_SECTIONS.has(activeSection) ? activeSection : 'overview';
    const projection = await runtime.engagementService.workspace(engagementId);
    return this.viewResult('workspace.studio.engagements.show', {
      title: `${projection.engagement.title} — Studio`,
      section: 'studio',
      activeSection: normalized,
      actor: req.studioActor,
      ...projection,
    });
  }
}
