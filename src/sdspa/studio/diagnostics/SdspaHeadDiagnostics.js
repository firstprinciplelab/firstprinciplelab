'use strict';
import { deepFreeze, redact, resolveService } from '../support/index.js';
export class SdspaHeadDiagnostics {
  constructor(options = {}) { this.app = options.app || null; this.manager = options.manager || null; }
  async inspect() {
    const service = this.manager || resolveService(this.app, ['sdspa.manager'], null);
    let snapshot = null;
    try { snapshot = typeof service?.snapshot === 'function' ? await service.snapshot() : typeof service?.toJSON === 'function' ? service.toJSON() : service; } catch (error) { return deepFreeze({ ok: false, area: 'head management', error: { code: error.code || null, message: error.message } }); }
    return deepFreeze({ ok: Boolean(service), area: 'head management', available: Boolean(service), snapshot: redact(snapshot) });
  }
}
export default SdspaHeadDiagnostics;
