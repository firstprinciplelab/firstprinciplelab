'use strict';
import { resolveService, redact } from '../support/index.js';

export class LiveStateDiagnostics {
  constructor({ app = null } = {}) { this.app = app; }
  async inspect() {
    const store = resolveService(this.app, ['live.state', 'live.state.store', 'live.store'], null);
    const health = typeof store?.health === 'function' ? await store.health() : null;
    const stats = typeof store?.stats === 'function' ? await store.stats() : null;
    return { available: Boolean(store), type: store?.constructor?.name || null, health: redact(health), stats: redact(stats) };
  }
}
export default LiveStateDiagnostics;
