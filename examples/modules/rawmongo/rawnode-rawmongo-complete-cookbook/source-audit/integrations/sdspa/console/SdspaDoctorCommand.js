'use strict';
import { resolveService, write } from './support.js';

export class SdspaDoctorCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:doctor {--json : Emit JSON}';
  static command = 'sdspa:doctor';
  static description = 'Validate the canonical RawNode SDSPA runtime, manifest, protocol, and browser contract.';
  signature = SdspaDoctorCommand.signature;
  description = SdspaDoctorCommand.description;

  async handle() {
    const health = resolveService(this, 'sdspa.health');
    const result = await health?.check?.() || { ok: false, status: 'unhealthy', issues: [{ level: 'error', code: 'SDSPA_HEALTH_SERVICE_MISSING' }] };
    write(this, result);
    return result.ok ? 0 : 1;
  }
}
export default SdspaDoctorCommand;
