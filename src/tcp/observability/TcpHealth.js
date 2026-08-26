'use strict';

export class TcpHealth {
  constructor(target, options = {}) { this.target = target; this.name = options.name || 'tcp'; }
  snapshot() {
    const target = this.target;
    const state = target?.state || target?.status || 'unknown';
    const address = safe(() => target?.address?.(), null);
    const pressure = safe(() => target?.pressure?.(), null);
    const skinHealth = safe(() => target?.tcpSkin?.health?.(), null);
    const healthyState = !['failed', 'closed'].includes(state);
    const saturated = pressure?.saturated === true || skinHealth?.saturated === true;
    return {
      name: this.name,
      ok: healthyState && !saturated,
      state,
      address,
      connections: Number(target?.connections || 0),
      pressure,
      skin: skinHealth,
      timestamp: Date.now(),
    };
  }
}
function safe(fn, fallback) { try { return fn(); } catch { return fallback; } }
export default TcpHealth;
