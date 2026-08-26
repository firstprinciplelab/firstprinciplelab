'use strict';

import { deepFreeze, mapConcurrent, withTimeout } from '../support/safe.js';

export class SecurityHealth {
  constructor(options = {}) {
    this.components = new Map();
    this.posture = options.posture || null;
    this.configuration = options.configuration || null;
    this.timeoutMs = Math.max(1, Number(options.timeoutMs) || 5_000);
    this.requirePosture = options.requirePosture !== false;
    this.last = null;
    for (const [name, component] of Object.entries(options.components || {})) this.register(name, component);
  }

  register(name, component, options = {}) { this.components.set(String(name), { component, required: options.required !== false }); return this; }
  remove(name) { return this.components.delete(String(name)); }

  async check(options = {}) {
    const rows = [...this.components.entries()];
    const results = await mapConcurrent(rows, Math.min(rows.length || 1, 16), async ([name, definition]) => {
      const component = typeof definition.component === 'function' && !definition.component.health && !definition.component.check ? definition.component() : definition.component;
      try {
        let value;
        if (typeof component?.health === 'function') value = await withTimeout(component.health(), options.timeoutMs || this.timeoutMs, `security health ${name}`, { signal: options.signal });
        else if (typeof component?.check === 'function') value = await withTimeout(component.check(), options.timeoutMs || this.timeoutMs, `security health ${name}`, { signal: options.signal });
        else value = { ok: !!component, ready: !!component, live: true };
        return { name, required: definition.required, ok: value?.ok !== false, ready: value?.ready !== false, live: value?.live !== false, details: value };
      } catch (error) { return { name, required: definition.required, ok: false, ready: false, live: true, error: { name: error?.name, code: error?.code, message: error?.message || String(error) } }; }
    }, { signal: options.signal, label: 'security health checks' });
    let posture = this.posture?.lastReport || null;
    if (options.refreshPosture === true) posture = await this.posture?.inspect?.({}, { refresh: true, signal: options.signal });
    const required = results.filter((entry) => entry.required);
    const postureReady = !this.requirePosture || posture?.ok === true;
    const ok = required.every((entry) => entry.ok) && postureReady;
    const ready = required.every((entry) => entry.ready) && postureReady;
    const live = results.every((entry) => entry.live !== false);
    const report = deepFreeze({ ok, ready, live, state: !live ? 'failed' : !ready ? 'degraded' : 'ready', checkedAt: new Date().toISOString(), profile: this.configuration?.get?.('profile') || null, posture: posture ? { ok: posture.ok, status: posture.status, score: posture.score, checkedAt: posture.checkedAt } : null, postureRequired: this.requirePosture, postureMissing: this.requirePosture && !posture, components: results });
    this.last = report;
    return report;
  }
  snapshot() { return { registered: [...this.components.keys()], last: this.last }; }
}
export default SecurityHealth;
