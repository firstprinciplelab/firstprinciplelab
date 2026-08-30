'use strict';

import ClientPortalMutationController from './ClientPortalMutationController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';
import { routeParam } from '#app/Studio/Http/studioRequest.js';

const PERMISSIONS = Object.freeze({
  message: 'client.messages.create',
  review: 'client.reviews.create',
  approval: 'client.approvals.create',
  support: 'client.support.create',
});

export default class SecureClientPortalMutationController extends ClientPortalMutationController {
  async create(req, res) {
    const actor = await requireStudioActor(req, res);
    const action = String(routeParam(req, 'action') || '');
    await assertStudioPermission(actor, PERMISSIONS[action] || 'client.portal.access');
    req.studioActor = actor;
    return super.create(req, res);
  }
}
