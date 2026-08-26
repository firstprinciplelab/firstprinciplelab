'use strict';

export class AccessRegistrar {
  constructor(app, access, config = {}) {
    this.app = app;
    this.access = access;
    this.config = config;
  }

  registerGate() {
    const gate = this._resolve('gate') || this._resolve('auth.gate');
    if (!gate || typeof gate.before !== 'function' || this.access.gateIntegrated) return false;
    gate.before(async (user, ability, args = []) => {
      const subject = Array.isArray(args) ? args[0] : args;
      return this.access.gateInspect(user, ability, subject, { source: 'gate' });
    });
    this.access.gateIntegrated = true;
    return true;
  }

  registerPolicies(policies = {}) {
    for (const [model, Policy] of Object.entries(policies || {})) this.access.policy(model, Policy);
    return this;
  }

  async syncDefaults() {
    return this.access.syncDefaults();
  }

  _resolve(key) {
    try { return this.app?.resolve?.(key); } catch { return null; }
  }
}

export default AccessRegistrar;
