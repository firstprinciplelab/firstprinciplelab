'use strict';

import { SecurityPolicyError } from '../support/errors.js';
import { deepFreeze, sanitizeIdentifier } from '../support/safe.js';

export class SecurityPolicyRegistry {
  constructor(options = {}) {
    this.maxPolicies = Math.max(1, Number(options.maxPolicies) || 10_000);
    this.duplicatePolicy = options.duplicatePolicy || 'reject';
    this.policies = new Map();
    this.revision = 0;
    this.frozen = false;
  }

  register(name, policy, options = {}) {
    if (this.frozen) throw new SecurityPolicyError('Security policy registry is frozen.', { code: 'SECURITY_POLICY_REGISTRY_FROZEN' });
    if (name && typeof name === 'object') { options = policy || {}; policy = name; name = policy.name; }
    const normalized = normalizePolicy(name, policy, options);
    const duplicate = options.duplicate || this.duplicatePolicy;
    if (this.policies.has(normalized.name) && duplicate !== 'replace') {
      if (duplicate === 'ignore') return this.policies.get(normalized.name);
      throw new SecurityPolicyError(`Security policy '${normalized.name}' is already registered.`, { code: 'SECURITY_POLICY_DUPLICATE' });
    }
    if (!this.policies.has(normalized.name) && this.policies.size >= this.maxPolicies) throw new SecurityPolicyError(`Security policy registry exceeds ${this.maxPolicies} entries.`, { code: 'SECURITY_POLICY_LIMIT' });
    this.policies.set(normalized.name, normalized);
    this.revision++;
    return normalized;
  }

  registerMany(values = [], options = {}) {
    const output = [];
    if (Array.isArray(values)) for (const value of values) output.push(this.register(value.name, value, options));
    else for (const [name, value] of Object.entries(values || {})) output.push(this.register(name, value, options));
    return output;
  }

  get(name) { return this.policies.get(String(name)) || null; }
  has(name) { return this.policies.has(String(name)); }
  remove(name) { if (this.frozen) return false; const removed = this.policies.delete(String(name)); if (removed) this.revision++; return removed; }
  list(options = {}) { const rows = [...this.policies.values()]; return options.functions === true ? rows : rows.map(publicPolicy); }
  freeze() { this.frozen = true; return this; }
  unfreeze() { this.frozen = false; return this; }
  snapshot() { return deepFreeze({ frozen: this.frozen, revision: this.revision, count: this.policies.size, policies: this.list() }); }
}

function normalizePolicy(name, policy, options) {
  const source = typeof policy === 'function' ? { evaluate: policy } : { ...(policy || {}) };
  const policyName = sanitizeIdentifier(name || source.name, '', 256);
  if (!policyName) throw new SecurityPolicyError('Security policy name is required.', { code: 'SECURITY_POLICY_NAME_REQUIRED' });
  if (typeof source.evaluate !== 'function') throw new SecurityPolicyError(`Security policy '${policyName}' requires evaluate().`, { code: 'SECURITY_POLICY_EVALUATOR_REQUIRED' });
  return Object.freeze({
    name: policyName,
    description: source.description || options.description || null,
    priority: Number(source.priority ?? options.priority ?? 0),
    terminal: source.terminal === true,
    cacheable: source.cacheable === true,
    tags: Object.freeze(Array.isArray(source.tags) ? [...source.tags] : []),
    metadata: deepFreeze({ ...(source.metadata || {}) }),
    evaluate: source.evaluate,
  });
}

function publicPolicy(policy) { return { name: policy.name, description: policy.description, priority: policy.priority, terminal: policy.terminal, cacheable: policy.cacheable, tags: policy.tags, metadata: policy.metadata }; }

export default SecurityPolicyRegistry;
