'use strict';

import { safeResolve } from '../Support/safe.js';

export default class ChatPresenceTopology {
  constructor(options = {}) { this.app = options.app || null; this.presence = options.presence || null; }
  snapshot() {
    const cluster = safeResolve(this.app, 'ws.cluster', null);
    const distributed = safeResolve(this.app, 'ws.presence', null);
    return Object.freeze({
      mode: distributed ? 'distributed' : 'memory',
      local: this.presence?.snapshotAll?.() || null,
      websocket: resolveCallable(this.app, 'ws.health'),
      routes: resolveCallable(this.app, 'routes.health'),
      cluster: cluster?.health?.() || cluster?.snapshot?.() || null,
      distributedPresence: distributed
        ? { enabled: true, nodeId: distributed.nodeId || null, started: distributed._started === true, stats: distributed.stats ? { ...distributed.stats } : null }
        : { enabled: false },
      at: Date.now(),
    });
  }
}
function resolveCallable(app, key) {
  const value = safeResolve(app, key, null);
  try { return typeof value === 'function' ? value() : value; } catch { return null; }
}
