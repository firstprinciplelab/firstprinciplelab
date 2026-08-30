'use strict';

import StudioWorkflowController from './StudioWorkflowController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureStudioWorkflowController extends StudioWorkflowController {
  async transition(req, res) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, 'studio.engagement.transition');
    req.studioActor = actor;
    return super.transition(req, res);
  }
}
