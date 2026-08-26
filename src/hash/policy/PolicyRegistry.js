'use strict';

import { HashPolicy } from './HashPolicy.js';
import { BUILTIN_PROFILES } from './profiles.js';
import { hashError } from '../errors/HashError.js';

export class PolicyRegistry {
  constructor(options = {}) {
    this._policies = new Map();
    for (const [name, value] of Object.entries(BUILTIN_PROFILES)) this._policies.set(name, new HashPolicy(value));
    for (const [name, value] of Object.entries(options.profiles || {})) this.register(name, value, { replace: true });
  }

  register(name, policy, options = {}) {
    const key = String(name || '').trim();
    if (!key) throw hashError('HashConfigurationError', 'Hash profile name is required');
    if (this._policies.has(key) && options.replace !== true) {
      throw hashError('HashConfigurationError', `Hash profile already exists: ${key}`);
    }
    const value = policy instanceof HashPolicy ? policy : new HashPolicy({ ...policy, name: policy?.profile || policy?.name || 'focused-v1' });
    this._policies.set(key, value.with({ name: key }));
    return this;
  }

  get(name = 'focused-v1') {
    const value = this._policies.get(String(name));
    if (!value) throw hashError('HashConfigurationError', `Unknown hash profile: ${name}`);
    return value;
  }

  has(name) {
    return this._policies.has(String(name));
  }

  names() {
    return Array.from(this._policies.keys());
  }

  snapshot() {
    return Object.fromEntries(Array.from(this._policies, ([name, policy]) => [name, policy.toJSON()]));
  }
}

export default PolicyRegistry;
