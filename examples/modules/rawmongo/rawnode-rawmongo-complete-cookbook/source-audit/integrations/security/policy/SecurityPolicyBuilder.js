'use strict';

import { deepFreeze, sanitizeIdentifier } from '../support/safe.js';

export class SecurityPolicyBuilder {
  constructor(name = null) {
    this.name = name ? sanitizeIdentifier(name, 'policy-plan', 256) : null;
    this.entries = [];
    this.metadata = {};
  }

  use(policy, options = {}) { this.entries.push(normalizeEntry(policy, options)); return this; }
  require(policy, options = {}) { return this.use(policy, { ...options, required: true }); }
  optional(policy, options = {}) { return this.use(policy, { ...options, required: false }); }
  when(predicate, policy, options = {}) { return this.use(policy, { ...options, when: predicate }); }
  unless(predicate, policy, options = {}) { return this.use(policy, { ...options, when: async (...args) => !(await predicate(...args)) }); }
  obligate(name, value = true) { this.entries.push({ type: 'obligation', name: sanitizeIdentifier(name, 'obligation', 256), value }); return this; }
  describe(metadata = {}) { Object.assign(this.metadata, metadata); return this; }
  compile(compiler, options = {}) { return compiler.compile(this, options); }
  toJSON() { return deepFreeze({ name: this.name, metadata: { ...this.metadata }, entries: this.entries.map((entry) => ({ ...entry, when: entry.when ? '[function]' : undefined })) }); }
}

function normalizeEntry(policy, options) {
  if (typeof policy === 'object' && policy && !Array.isArray(policy)) return { type: 'policy', ...policy, ...options, name: policy.name || policy.policy };
  return { type: 'policy', name: String(policy), ...options };
}

export function securityPolicy(name = null) { return new SecurityPolicyBuilder(name); }
export default SecurityPolicyBuilder;
