'use strict';

import StudioWorkspaceController from './StudioWorkspaceController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureStudioWorkspaceController extends StudioWorkspaceController {
  async prepare(req, res) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, 'studio.workspace.access');
    req.studioActor = actor;
    return actor;
  }

  async index(req, res) { await this.prepare(req, res); return super.index(req, res); }
  async workQueue(req, res) { await this.prepare(req, res); return super.workQueue(req, res); }
  async show(req, res) { await this.prepare(req, res); return super.show(req, res); }
  async section(req, res) { await this.prepare(req, res); return super.section(req, res); }
}
