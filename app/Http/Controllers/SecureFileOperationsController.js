'use strict';

import FileOperationsController from './FileOperationsController.js';
import {
  requireStudioActor, assertStudioPermission,
} from '#app/Studio/Runtime/StudioIdentityContext.js';

export default class SecureFileOperationsController extends FileOperationsController {
  async prepare(req, res, permission, options = {}) {
    const actor = await requireStudioActor(req, res);
    await assertStudioPermission(actor, permission);
    if (options.recent === true) {
      const runtime = await (await import('#app/Files/Runtime/FileRuntime.js')).getFileRuntime();
      if (typeof runtime.identity?.requireRecentAuthentication === 'function') {
        await runtime.identity.requireRecentAuthentication(actor);
      } else if (process.env.NODE_ENV === 'production') {
        const error = new Error('Recent authentication is required.');
        error.code = 'RECENT_AUTHENTICATION_REQUIRED';
        error.status = 403;
        throw error;
      }
    }
    req.fileActor = actor;
  }

  async index(req, res) { await this.prepare(req, res, 'studio.files.operations.read'); return super.index(req, res); }
  async health(req, res) { await this.prepare(req, res, 'studio.files.worker.health'); return super.health(req, res); }
  async deadLetters(req, res) { await this.prepare(req, res, 'studio.files.operations.read'); return super.deadLetters(req, res); }
  async deadLetter(req, res) { await this.prepare(req, res, 'studio.files.operations.read'); return super.deadLetter(req, res); }
  async replay(req, res) { await this.prepare(req, res, 'studio.files.dead-letter.replay', { recent: true }); return super.replay(req, res); }
  async reconciliation(req, res) { await this.prepare(req, res, 'studio.files.storage.reconcile'); return super.reconciliation(req, res); }
  async cleanupQuarantine(req, res) { await this.prepare(req, res, 'studio.files.quarantine.manage', { recent: true }); return super.cleanupQuarantine(req, res); }
}
