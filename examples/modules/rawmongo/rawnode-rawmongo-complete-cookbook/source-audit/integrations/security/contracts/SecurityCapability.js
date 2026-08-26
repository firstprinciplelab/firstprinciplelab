'use strict';

import { deepFreeze, randomId, redact, sanitizeIdentifier, withTimeout } from '../support/safe.js';
import { SecurityCapabilityError } from '../support/errors.js';

export class SecurityCapability {
  constructor(input = {}) {
    if (!input.id) throw new SecurityCapabilityError('Security capability requires an id.', { code: 'SECURITY_CAPABILITY_ID_REQUIRED' });
    if (typeof input.probe !== 'function') throw new SecurityCapabilityError(`Security capability '${input.id}' requires probe().`, { code: 'SECURITY_CAPABILITY_PROBE_REQUIRED' });
    this.id = sanitizeIdentifier(input.id, 'capability', 128);
    this.module = sanitizeIdentifier(input.module || input.id, this.id, 128);
    this.version = input.version || 1;
    this.description = input.description || null;
    this.critical = input.critical === true;
    this.requiredIn = Object.freeze(Array.isArray(input.requiredIn) ? [...input.requiredIn] : []);
    this.controls = Object.freeze(Array.isArray(input.controls) ? [...input.controls] : []);
    this.tags = Object.freeze(Array.isArray(input.tags) ? [...input.tags] : []);
    this.dependencies = Object.freeze(Array.isArray(input.dependencies) ? [...input.dependencies] : []);
    this._probe = input.probe;
    this._evaluate = typeof input.evaluate === 'function' ? input.evaluate : null;
    this._contain = typeof input.contain === 'function' ? input.contain : null;
    this._keys = typeof input.keys === 'function' ? input.keys : null;
    this._close = typeof input.close === 'function' ? input.close : null;
    this.metadata = deepFreeze(redact(input.metadata || {}));
    this.registeredAt = new Date().toISOString();
    this.instanceId = randomId('capability');
  }

  async probe(context = {}, options = {}) {
    const started = performance.now();
    try {
      const value = await withTimeout(this._probe(context, options), options.timeoutMs, `security capability ${this.id}`, { signal: options.signal });
      const normalized = normalizeProbe(value);
      return deepFreeze({
        id: this.id,
        module: this.module,
        critical: this.critical,
        controls: this.controls,
        durationMs: performance.now() - started,
        checkedAt: new Date().toISOString(),
        ...normalized,
      });
    } catch (error) {
      return deepFreeze({
        id: this.id,
        module: this.module,
        critical: this.critical,
        controls: this.controls,
        ok: false,
        ready: false,
        live: true,
        available: true,
        durationMs: performance.now() - started,
        checkedAt: new Date().toISOString(),
        error: redact({ name: error?.name, code: error?.code, message: error?.message || String(error) }),
        findings: [],
      });
    }
  }

  async evaluate(operation, context, options = {}) {
    if (!this._evaluate) return null;
    return await this._evaluate(operation, context, options);
  }

  async contain(action, context = {}, options = {}) {
    if (!this._contain) return { supported: false, capability: this.id, action };
    return await this._contain(action, context, options);
  }

  async keyReferences(context = {}, options = {}) {
    if (!this._keys) return [];
    const values = await this._keys(context, options);
    return Array.isArray(values) ? values : values ? [values] : [];
  }

  async close() { await this._close?.(); }

  snapshot() {
    return deepFreeze({
      id: this.id,
      module: this.module,
      version: this.version,
      description: this.description,
      critical: this.critical,
      requiredIn: this.requiredIn,
      controls: this.controls,
      tags: this.tags,
      dependencies: this.dependencies,
      metadata: this.metadata,
      registeredAt: this.registeredAt,
      instanceId: this.instanceId,
      supports: { evaluate: !!this._evaluate, contain: !!this._contain, keys: !!this._keys },
    });
  }
}

function normalizeProbe(value) {
  if (value == null) return { ok: true, ready: true, live: true, available: true, findings: [], snapshot: null };
  if (typeof value === 'boolean') return { ok: value, ready: value, live: true, available: true, findings: [], snapshot: null };
  const snapshot = redact(value.snapshot ?? value.diagnostics ?? value.details ?? value);
  const available = value.available !== false;
  const live = value.live !== false;
  const ready = value.ready ?? value.ok ?? available;
  return {
    ok: value.ok ?? (available && live && ready !== false),
    ready: ready !== false,
    live,
    available,
    state: value.state || null,
    profile: value.profile || snapshot?.profile || null,
    distributed: value.distributed ?? snapshot?.distributed ?? null,
    findings: Array.isArray(value.findings) ? value.findings.map((entry) => redact(entry)) : [],
    snapshot,
  };
}

export default SecurityCapability;
