'use strict';

import { SecurityCapability } from '../contracts/SecurityCapability.js';
import { SecurityCapabilityError } from '../support/errors.js';
import { deepFreeze, mapConcurrent, safeResolve, toArray } from '../support/safe.js';

export class SecurityCapabilityRegistry {
  constructor(options = {}) {
    this.app = options.app || null;
    this.maxCapabilities = Math.max(1, Number(options.maxCapabilities) || 1_000);
    this.duplicatePolicy = options.duplicatePolicy || 'reject';
    this.capabilities = new Map();
    this.evaluators = new Set();
    this.keyProviders = new Set();
    this.responders = new Set();
    this.frozen = false;
    this.closed = false;
    this.revision = 0;
    this.lastProbe = null;
  }

  register(capability, options = {}) {
    if (this.closed) throw new SecurityCapabilityError('Security capability registry is closed.', { code: 'SECURITY_CAPABILITY_REGISTRY_CLOSED' });
    if (this.frozen) throw new SecurityCapabilityError('Security capability registry is frozen.', { code: 'SECURITY_CAPABILITY_REGISTRY_FROZEN' });
    const value = capability instanceof SecurityCapability ? capability : new SecurityCapability(capability);
    const duplicate = options.duplicate || this.duplicatePolicy;
    if (this.capabilities.has(value.id) && duplicate !== 'replace') {
      if (duplicate === 'ignore') return this.capabilities.get(value.id);
      throw new SecurityCapabilityError(`Security capability '${value.id}' is already registered.`, { code: 'SECURITY_CAPABILITY_DUPLICATE' });
    }
    if (!this.capabilities.has(value.id) && this.capabilities.size >= this.maxCapabilities) {
      throw new SecurityCapabilityError(`Security capability registry exceeds ${this.maxCapabilities} entries.`, { code: 'SECURITY_CAPABILITY_LIMIT' });
    }
    const previous = this.capabilities.get(value.id);
    if (previous) this._unindex(previous);
    this.capabilities.set(value.id, value);
    this._index(value);
    this.revision++;
    return value;
  }

  registerMany(values = [], options = {}) {
    const output = [];
    for (const value of values) output.push(this.register(value, options));
    return output;
  }

  discoverTagged(options = {}) {
    if (this.closed) throw new SecurityCapabilityError('Security capability registry is closed.', { code: 'SECURITY_CAPABILITY_REGISTRY_CLOSED' });
    const app = options.app || this.app;
    const tags = toArray(options.tags || ['security.capability']);
    const discovered = [];
    for (const tag of tags) {
      const keys = new Set();
      for (const target of [app, app?.container]) {
        try { for (const key of target?.keysTagged?.(tag) || []) keys.add(key); } catch {}
      }
      for (const key of keys) {
        const value = safeResolve(app, key, null);
        if (!value) continue;
        const candidates = Array.isArray(value) ? value : [value];
        for (const candidate of candidates) {
          try {
            const capability = candidate instanceof SecurityCapability
              ? candidate
              : (typeof candidate?.securityCapability === 'function' ? candidate.securityCapability({ app, key }) : candidate);
            if (capability?.id && typeof capability?.probe === 'function') discovered.push(this.register(capability, { duplicate: options.duplicate || 'ignore' }));
          } catch (error) {
            if (options.failFast) throw error;
          }
        }
      }
    }
    return discovered;
  }

  get(id) { return this.capabilities.get(String(id)) || null; }
  has(id) { return this.capabilities.has(String(id)); }
  remove(id) {
    if (this.frozen) return false;
    const key = String(id);
    const capability = this.capabilities.get(key);
    const removed = this.capabilities.delete(key);
    if (removed) { this._unindex(capability); this.revision++; }
    return removed;
  }
  list(options = {}) {
    const values = [...this.capabilities.values()];
    return options.instances === true ? values : values.map((entry) => entry.snapshot());
  }
  freeze() { this.frozen = true; return this; }
  unfreeze() { if (!this.closed) this.frozen = false; return this; }

  async probeAll(context = {}, options = {}) {
    const values = [...this.capabilities.values()];
    const results = await mapConcurrent(values, options.concurrency || 8, async (capability) => await capability.probe(context, options), { signal: options.signal, label: 'security capability probes' });
    const byId = Object.fromEntries(results.map((result) => [result.id, result]));
    const report = deepFreeze({
      ok: results.every((result) => result.ok !== false || result.available === false),
      checkedAt: new Date().toISOString(),
      revision: this.revision,
      count: results.length,
      available: results.filter((result) => result.available !== false).length,
      ready: results.filter((result) => result.ready !== false && result.available !== false).length,
      failed: results.filter((result) => result.ok === false && result.available !== false).length,
      unavailable: results.filter((result) => result.available === false).length,
      results,
      byId,
    });
    this.lastProbe = report;
    return report;
  }

  async evaluate(operation, context, options = {}) {
    const values = [...this.evaluators].map((id) => this.capabilities.get(id)).filter(Boolean);
    const evaluated = await mapConcurrent(
      values,
      options.capabilityConcurrency || options.concurrency || 8,
      async (capability) => ({ capability: capability.id, decision: await capability.evaluate(operation, context, options) }),
      { signal: options.signal, label: 'security capability evaluation' },
    );
    return evaluated.filter((entry) => entry.decision != null);
  }

  async contain(action, context = {}, options = {}) {
    const selected = options.capabilities ? toArray(options.capabilities) : [...this.capabilities.keys()];
    const results = [];
    for (const id of selected) {
      const capability = this.get(id);
      if (!capability) continue;
      try { results.push({ capability: id, ...(await capability.contain(action, context, options)) }); }
      catch (error) {
        results.push({ capability: id, supported: true, action, error: { name: error?.name, code: error?.code, message: error?.message || String(error) } });
        if (options.failFast) throw error;
      }
    }
    return results;
  }

  async keyReferences(context = {}, options = {}) {
    const values = [...this.keyProviders].map((id) => this.capabilities.get(id)).filter(Boolean);
    const groups = await mapConcurrent(
      values,
      options.concurrency || 8,
      async (capability) => {
        try {
          const references = await capability.keyReferences(context, options);
          return references.map((reference) => ({ ...reference, module: reference.module || capability.module }));
        } catch (error) {
          if (options.failFast) throw error;
          return [];
        }
      },
      { signal: options.signal, label: 'security key reference discovery' },
    );
    return groups.flat();
  }

  _index(capability) {
    if (capability?._evaluate) this.evaluators.add(capability.id);
    if (capability?._keys) this.keyProviders.add(capability.id);
    if (capability?._contain) this.responders.add(capability.id);
  }

  _unindex(capability) {
    if (!capability) return;
    this.evaluators.delete(capability.id);
    this.keyProviders.delete(capability.id);
    this.responders.delete(capability.id);
  }

  snapshot() {
    return deepFreeze({ frozen: this.frozen, closed: this.closed, revision: this.revision, count: this.capabilities.size, evaluators: this.evaluators.size, keyProviders: this.keyProviders.size, responders: this.responders.size, capabilities: this.list(), lastProbe: this.lastProbe });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.frozen = true;
    for (const capability of [...this.capabilities.values()].reverse()) {
      try { await capability.close(); } catch {}
    }
    this.capabilities.clear();
    this.evaluators.clear();
    this.keyProviders.clear();
    this.responders.clear();
  }
}

export default SecurityCapabilityRegistry;
