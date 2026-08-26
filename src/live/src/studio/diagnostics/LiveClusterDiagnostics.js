'use strict';
import { resolveService, redact } from '../support/index.js';
export class LiveClusterDiagnostics {
  constructor({ app = null } = {}) { this.app = app; }
  async inspect() {
    const cluster = resolveService(this.app, ['live.cluster', 'live.cluster.bridge'], null);
    const health = typeof cluster?.health === 'function' ? await cluster.health() : null;
    const stats = typeof cluster?.stats === 'function' ? await cluster.stats() : null;
    return { available: Boolean(cluster), enabled: Boolean(cluster?.enabled ?? cluster), type: cluster?.constructor?.name || null, health: redact(health), stats: redact(stats) };
  }
}
export default LiveClusterDiagnostics;
