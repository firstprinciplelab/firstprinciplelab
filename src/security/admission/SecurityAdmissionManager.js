'use strict';

import { deepFreeze, fingerprint, sanitizeIdentifier } from '../support/safe.js';

export class SecurityAdmissionManager {
  constructor(options = {}) {
    if (!options.store) throw new TypeError('SecurityAdmissionManager requires a store.');
    this.store = options.store;
    this.enabled = options.enabled !== false;
    this.defaultPolicy = normalizePolicy({ id: 'default', ...(options.default || {}) });
    this.policies = [];
    this.fingerprintKey = options.fingerprintKey || null;
    this.namespace = options.namespace || 'global';
    this.metrics = options.metrics || null;
    this.audit = options.audit || null;
    this.stats = { admitted: 0, denied: 0, degraded: 0 };
    for (const policy of options.policies || []) this.register(policy);
  }

  register(policy) { const value = normalizePolicy(policy); const index = this.policies.findIndex((entry) => entry.id === value.id); if (index === -1) this.policies.push(value); else this.policies[index] = value; this.policies.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)); return value; }
  remove(id) { const index = this.policies.findIndex((entry) => entry.id === id); if (index === -1) return false; this.policies.splice(index, 1); return true; }

  resolvePolicy(operation, context, overrides = {}) {
    const matched = this.policies.filter((policy) => matches(policy.match, operation, context));
    const selected = matched[0] || this.defaultPolicy;
    return normalizePolicy({ ...selected, ...overrides, id: overrides.id || selected.id, dimensions: overrides.dimensions || selected.dimensions });
  }

  async admit(operation, context = {}, overrides = {}) {
    if (!this.enabled) return deepFreeze({ allowed: true, disabled: true, operation });
    const policy = this.resolvePolicy(operation, context, overrides);
    const keys = dimensionKeys(policy, operation, context, this.namespace, this.fingerprintKey);
    const results = [];
    for (const entry of keys) {
      const result = await this.store.consume(entry.key, { capacity: policy.capacity, refillPerSecond: policy.refillPerSecond, cost: overrides.cost || policy.cost, ttlMs: policy.ttlMs });
      results.push({ dimension: entry.dimension, keyFingerprint: fingerprint(entry.key, { key: this.fingerprintKey, domain: 'rawnode:security:admission-key' }), ...result });
      if (!result.allowed) break;
    }
    const denied = results.find((result) => !result.allowed);
    const degraded = results.some((result) => result.degraded);
    const output = deepFreeze({
      allowed: !denied,
      policy: policy.id,
      operation,
      retryAfterMs: denied?.retryAfterMs || 0,
      remaining: results.length ? Math.min(...results.map((result) => Number(result.remaining) || 0)) : null,
      distributed: this.store.distributed === true,
      degraded,
      results,
    });
    this.stats[denied ? 'denied' : 'admitted']++;
    if (degraded) this.stats.degraded++;
    this.metrics?.inc?.('admission_total', { outcome: denied ? 'denied' : 'allowed', policy: policy.id });
    if (denied) await this.audit?.record?.({ name: 'security.admission.denied', category: 'abuse', action: operation, outcome: 'failure', severity: 'medium', subject: context.subject, tenant: context.tenant, network: context.network, evidence: output });
    return output;
  }

  async reset(operation, context = {}, overrides = {}) { const policy = this.resolvePolicy(operation, context, overrides); const keys = dimensionKeys(policy, operation, context, this.namespace, this.fingerprintKey); const results = []; for (const entry of keys) results.push(await this.store.reset(entry.key)); return results.every(Boolean); }
  async health() { const store = await this.store.health?.() || { ok: true, distributed: this.store.distributed === true }; return { ok: store.ok !== false, ready: store.ready !== false, live: store.live !== false, enabled: this.enabled, distributed: this.store.distributed === true, policyCount: this.policies.length + 1, store, stats: { ...this.stats } }; }
  snapshot() { return { enabled: this.enabled, namespace: this.namespace, defaultPolicy: this.defaultPolicy, policies: [...this.policies], store: this.store.snapshot?.() || { distributed: this.store.distributed === true }, stats: { ...this.stats } }; }
  async close() { await this.store.close?.(); }
}

function normalizePolicy(input = {}) { return Object.freeze({ id: sanitizeIdentifier(input.id || input.name || 'policy', 'policy', 128), priority: Number(input.priority) || 0, capacity: Math.max(0.000001, Number(input.capacity) || 120), refillPerSecond: Math.max(0, Number(input.refillPerSecond ?? input.refill ?? 2)), cost: Math.max(0.000001, Number(input.cost) || 1), ttlMs: Math.max(1_000, Number(input.ttlMs) || 120_000), dimensions: Object.freeze(Array.isArray(input.dimensions) && input.dimensions.length ? [...input.dimensions] : ['tenant', 'subject', 'ip']), match: Object.freeze({ ...(input.match || {}) }) }); }
function matches(match, operation, context) { if (!match || !Object.keys(match).length) return true; if (match.operation && !test(match.operation, operation)) return false; if (match.protocol && !test(match.protocol, context.protocol)) return false; if (match.tenant && !test(match.tenant, context.tenant?.id)) return false; if (match.authenticated != null && !!context.assurance?.authenticated !== !!match.authenticated) return false; return true; }
function test(expected, actual) { if (expected instanceof RegExp) { expected.lastIndex = 0; return expected.test(String(actual || '')); } if (Array.isArray(expected)) return expected.some((entry) => test(entry, actual)); const value = String(expected); if (value.includes('*')) return new RegExp(`^${value.split('*').map(escapeRegExp).join('.*')}$`).test(String(actual || '')); return String(actual || '') === value; }
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function dimensionKeys(policy, operation, context, namespace, key) {
  const output = [];
  for (const dimension of policy.dimensions) {
    let value;
    if (dimension === 'tenant') value = context.tenant?.id || 'global';
    else if (dimension === 'subject') value = context.subject?.fingerprint || context.subject?.id || context.actor?.fingerprint || context.actor?.id || 'anonymous';
    else if (dimension === 'ip') value = context.network?.ipFingerprint || (context.network?.ip ? fingerprint(context.network.ip, { key, domain: 'rawnode:security:ip' }) : 'unknown');
    else if (dimension === 'device') value = context.device?.fingerprint || context.device?.id || 'unknown';
    else if (dimension === 'token') value = context.token?.fingerprint || context.token?.jti || 'unknown';
    else if (dimension === 'session') value = context.session?.fingerprint || context.session?.id || 'unknown';
    else if (dimension === 'protocol') value = context.protocol || 'unknown';
    else if (dimension === 'operation') value = operation || context.operation || 'unknown';
    else value = context.attributes?.[dimension] || 'unknown';
    const valueFingerprint = fingerprint(value, { key, domain: `rawnode:security:admission:${dimension}:v1` }) || 'unknown';
    const operationFingerprint = dimension === 'operation'
      ? ''
      : fingerprint(operation || context.operation || 'unknown', { key, domain: 'rawnode:security:admission:operation:v1' });
    output.push({ dimension, key: `${namespace}:${policy.id}:${dimension}:${valueFingerprint}:${operationFingerprint || ''}` });
  }
  return output;
}
export default SecurityAdmissionManager;
