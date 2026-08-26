'use strict';
import { deepFreeze, redact, resolveService } from '../support/index.js';
export class SdspaLifecycleDiagnostics {
  constructor(options = {}) { this.app = options.app || null; this.manager = options.manager || null; }
  async inspect() {
    const service = this.manager || resolveService(this.app, ['sdspa.studio.manifest'], null);
    let snapshot = null;
    try { snapshot = typeof service?.snapshot === 'function' ? await service.snapshot() : typeof service?.toJSON === 'function' ? service.toJSON() : service; } catch (error) { return deepFreeze({ ok: false, area: 'page-module lifecycle', error: { code: error.code || null, message: error.message } }); }
    return deepFreeze({ ok: Boolean(service), area: 'page-module lifecycle', available: Boolean(service), snapshot: redact(snapshot) });
  }
}
export default SdspaLifecycleDiagnostics;
