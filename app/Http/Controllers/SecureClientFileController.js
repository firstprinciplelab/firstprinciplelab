'use strict';

import ClientFileController from './ClientFileController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureClientFileController extends ClientFileController {
  async prepare(req, res, permission) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, permission);
    req.fileActor = actor;
  }
  async index(req, res) { await this.prepare(req, res, 'client.artifacts.read'); return super.index(req, res); }
  async show(req, res) { await this.prepare(req, res, 'client.artifacts.read'); return super.show(req, res); }
  async downloadIntent(req, res) { await this.prepare(req, res, 'client.artifacts.download'); return super.downloadIntent(req, res); }
  async acknowledge(req, res) { await this.prepare(req, res, 'client.artifacts.acknowledge'); return super.acknowledge(req, res); }
}
