'use strict';

import ClientPortalController from './ClientPortalController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureClientPortalController extends ClientPortalController {
  async prepare(req, res) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, 'client.portal.access');
    req.studioActor = actor;
  }

  async index(req, res) { await this.prepare(req, res); return super.index(req, res); }
  async show(req, res) { await this.prepare(req, res); return super.show(req, res); }
  async section(req, res) { await this.prepare(req, res); return super.section(req, res); }
}
