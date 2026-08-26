'use strict';

import { normalizeRoleName } from './support/normalize.js';

export class RoleHierarchy {
  constructor(map = {}) {
    this.map = new Map();
    this.set(map);
  }

  set(map = {}) {
    this.map.clear();
    for (const [role, parents] of Object.entries(map || {})) {
      this.map.set(normalizeRoleName(role), (Array.isArray(parents) ? parents : [parents]).filter(Boolean).map(normalizeRoleName));
    }
    return this;
  }

  add(role, inherits = []) {
    const name = normalizeRoleName(role);
    const current = new Set(this.map.get(name) || []);
    for (const parent of Array.isArray(inherits) ? inherits : [inherits]) current.add(normalizeRoleName(parent));
    this.map.set(name, Array.from(current));
    return this;
  }

  expand(roles = []) {
    const out = new Set();
    const queue = (Array.isArray(roles) ? roles : [roles]).filter(Boolean).map(normalizeRoleName);
    while (queue.length) {
      const role = queue.shift();
      if (out.has(role)) continue;
      out.add(role);
      for (const parent of this.map.get(role) || []) {
        if (!out.has(parent)) queue.push(parent);
      }
    }
    return out;
  }

  has(roles, expected) {
    return this.expand(roles).has(normalizeRoleName(expected));
  }
}

export default RoleHierarchy;
