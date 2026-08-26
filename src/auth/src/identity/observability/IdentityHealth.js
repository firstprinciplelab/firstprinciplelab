'use strict';

import { deepFreeze } from '../support.js';

export class IdentityHealth {
  constructor(options = {}) {
    this.platform = options.platform || null;
    this.configuration = options.configuration || null;
    this.dependencies = options.dependencies || {};
    this.startedAt = Date.now();
  }

  liveness() {
    return deepFreeze({ ok: this.platform?.state !== 'closed', live: this.platform?.state !== 'closed', state: this.platform?.state || 'ready', uptimeMs: Date.now() - this.startedAt });
  }

  async readiness(options = {}) {
    const checks = [];
    const required = new Set(options.required || this.configuration?.get?.('diagnostics.requiredCapabilities', []) || []);
    for (const [name, dependency] of Object.entries(this.dependencies || {})) {
      if (!dependency) {
        checks.push({ name, ok: !required.has(name), required: required.has(name), status: 'unavailable' });
        continue;
      }
      try {
        const result = await healthOf(dependency);
        checks.push({ name, ok: result?.ok !== false && result?.ready !== false, required: required.has(name), status: result });
      } catch (error) {
        checks.push({ name, ok: false, required: required.has(name), status: { error: error.message, code: error.code || null } });
      }
    }
    const critical = checks.filter((entry) => entry.required && !entry.ok);
    const degraded = checks.filter((entry) => !entry.ok);
    return deepFreeze({ ok: critical.length === 0, ready: critical.length === 0, degraded: degraded.length > 0, profile: this.configuration?.profile?.name || null, checks, critical: critical.map((entry) => entry.name) });
  }

  async deep(options = {}) {
    const readiness = await this.readiness(options);
    const configuration = this.configuration?.diagnose?.(options) || null;
    const platform = await this.platform?.diagnose?.({ shallow: true });
    return deepFreeze({ ok: readiness.ok && configuration?.ok !== false && platform?.ok !== false, liveness: this.liveness(), readiness, configuration, platform });
  }
}

async function healthOf(value) {
  if (typeof value.health === 'function') return await value.health();
  if (typeof value.readiness === 'function') return await value.readiness();
  if (typeof value.snapshot === 'function') return { ok: true, snapshot: value.snapshot() };
  return { ok: true };
}
export default IdentityHealth;
