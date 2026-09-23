'use strict';

import StudioHandoffController from './StudioHandoffController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureStudioHandoffController extends StudioHandoffController {
  async prepare(req, res) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, 'studio.handoffs.manage');
    req.fileActor = actor;
  }
  async index(req, res) { await this.prepare(req, res); return super.index(req, res); }
  async request(req, res) { await this.prepare(req, res); return super.request(req, res); }
}
