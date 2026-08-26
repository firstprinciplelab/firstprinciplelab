'use strict';

import { compileWildcard, isWildcardPattern } from './support/wildcard.js';
import { normalizePermissionName } from './support/normalize.js';

export class PermissionMatcher {
  constructor(options = {}) {
    this.options = options || {};
    this.compiled = new Map();
    this.aliases = new Map();
    for (const [alias, target] of Object.entries(options.aliases?.permissions || options.permissionAliases || {})) {
      this.aliases.set(normalizePermissionName(alias), normalizePermissionName(target));
    }
  }

  normalize(ability) {
    const normalized = normalizePermissionName(ability);
    return this.aliases.get(normalized) || normalized;
  }

  matches(pattern, ability) {
    const p = this.normalize(pattern);
    const a = this.normalize(ability);
    if (p === a) return true;
    if (!this.options.enabled && !this.options.wildcard?.enabled) return false;
    if (!isWildcardPattern(p)) return false;
    let compiled = this.compiled.get(p);
    if (!compiled) {
      compiled = compileWildcard(p, this.options);
      this.compiled.set(p, compiled);
    }
    return compiled.test(a);
  }

  firstMatch(records, ability, effect = null) {
    const normalized = this.normalize(ability);
    for (const record of records || []) {
      if (effect && record.effect !== effect) continue;
      if (this.matches(record.name || record.permission_name || record.permission, normalized)) return record;
    }
    return null;
  }
}

export default PermissionMatcher;
