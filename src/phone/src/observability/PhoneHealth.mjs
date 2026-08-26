'use strict';

export class PhoneHealth {
  constructor(options = {}) { this.providers = options.providers || new Map(); this.circuits = options.circuits || new Map(); this.queue = options.queue || null; this.transport = options.transport || null; }
  async snapshot() {
    const providers = {};
    for (const [name, provider] of this.providers) {
      try { providers[name] = { ok: true, ...(await provider.health?.()), circuit: this.circuits.get(name)?.snapshot?.() || null }; }
      catch (error) { providers[name] = { ok: false, error: error?.message || String(error), circuit: this.circuits.get(name)?.snapshot?.() || null }; }
    }
    const configured = Object.keys(providers).length; const available = Object.values(providers).filter((provider) => provider.ok && provider.circuit?.state !== 'open').length;
    return { ok: configured > 0 && available > 0, configuredProviders: configured, availableProviders: available, providers, queue: this.queue?.stats?.() || null, transport: this.transport?.snapshot?.() || null, timestamp: new Date() };
  }
}
export default PhoneHealth;
