'use strict';
import { resolveService, redact } from '../support/index.js';
export class LiveDeliveryDiagnostics {
  constructor({ app = null } = {}) { this.app = app; }
  async inspect() {
    const ledger = resolveService(this.app, ['live.operation.ledger', 'live.delivery', 'live.operations'], null);
    const snapshot = typeof ledger?.snapshot === 'function' ? await ledger.snapshot() : typeof ledger?.stats === 'function' ? await ledger.stats() : null;
    return { available: Boolean(ledger), type: ledger?.constructor?.name || null, snapshot: redact(snapshot) };
  }
}
export default LiveDeliveryDiagnostics;
