'use strict';

import StudioFileController from './StudioFileController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureStudioFileController extends StudioFileController {
  async prepare(req, res, permission) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, permission);
    req.fileActor = actor;
  }
  async index(req, res) { await this.prepare(req, res, 'studio.artifacts.read'); return super.index(req, res); }
  async create(req, res) { await this.prepare(req, res, 'studio.artifacts.upload'); return super.create(req, res); }
  async createIntent(req, res) { await this.prepare(req, res, 'studio.artifacts.upload'); return super.createIntent(req, res); }
  async upload(req, res) { await this.prepare(req, res, 'studio.artifacts.upload'); return super.upload(req, res); }
  async show(req, res) { await this.prepare(req, res, 'studio.artifacts.read'); return super.show(req, res); }
  async transition(req, res) { await this.prepare(req, res, 'studio.artifacts.transition'); return super.transition(req, res); }
  async downloadIntent(req, res) { await this.prepare(req, res, 'studio.artifacts.download'); return super.downloadIntent(req, res); }
}
