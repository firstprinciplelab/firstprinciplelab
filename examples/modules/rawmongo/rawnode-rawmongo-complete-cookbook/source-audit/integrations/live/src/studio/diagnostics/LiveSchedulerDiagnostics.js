'use strict';
import { resolveService, redact } from '../support/index.js';
export class LiveSchedulerDiagnostics {
  constructor({ app = null } = {}) { this.app = app; }
  async inspect() {
    const scheduler = resolveService(this.app, ['live.scheduler', 'live.action.scheduler'], null);
    const snapshot = typeof scheduler?.snapshot === 'function' ? await scheduler.snapshot() : typeof scheduler?.stats === 'function' ? await scheduler.stats() : null;
    return { available: Boolean(scheduler), type: scheduler?.constructor?.name || null, snapshot: redact(snapshot) };
  }
}
export default LiveSchedulerDiagnostics;
