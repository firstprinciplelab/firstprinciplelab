'use strict';
import { resolveService, redact } from '../support/index.js';
export class LiveResumeDiagnostics {
  constructor({ app = null } = {}) { this.app = app; }
  async inspect() {
    const registry = resolveService(this.app, ['live.resume', 'live.resume.registry'], null);
    const snapshot = typeof registry?.snapshot === 'function' ? await registry.snapshot() : typeof registry?.stats === 'function' ? await registry.stats() : null;
    return { available: Boolean(registry), type: registry?.constructor?.name || null, snapshot: redact(snapshot) };
  }
}
export default LiveResumeDiagnostics;
