'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFirstPrincipleLabStudio } from '#app/Studio/Runtime/StudioRuntime.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';
import { input } from '#app/Studio/Http/studioRequest.js';

export default class StudioEngagementAdminController extends Controller {
  async create(req, res) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, 'studio.engagement.create');
    const runtime = await getFirstPrincipleLabStudio();
    const values = await input(req);
    runtime.studioCsrf.verify(values._token || values.csrf, {
      purpose: 'studio:engagement.create',
      actorId: actor.id,
      sessionId: actor.sessionId,
      organizationId: actor.organizationId,
      resourceId: values.clientOrganizationId,
      version: 0,
    });
    const engagement = await runtime.engagementService.createEngagement(values, actor);
    return this.redirectResult(`/workspace/studio/engagements/${engagement.id}`, 303);
  }
}
