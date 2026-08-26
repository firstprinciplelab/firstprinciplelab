'use strict';

import { isWildcardPattern } from './support/wildcard.js';
import { effectOf, normalizePermissionName, normalizeRoleName } from './support/normalize.js';

export class PermissionResolver {
  constructor({ roles, permissions, assignments, cache, matcher, hierarchy, config = {}, metrics = null } = {}) {
    this.roles = roles;
    this.permissions = permissions;
    this.assignments = assignments;
    this.cache = cache;
    this.matcher = matcher;
    this.hierarchy = hierarchy;
    this.config = config;
    this.metrics = metrics;
  }

  async resolve(user, context = {}) {
    if (!user) return this.empty();
    const version = await this.cache?.versionFor?.(user.constructor?.name || 'User', user._id || user.id, context.guard, context.tenantId || '_global', context.teamId || '_global');
    const cacheKey = this.cache?.keyFor?.(user, { ...context, version });
    const cached = cacheKey ? await this.cache.get(cacheKey) : undefined;
    if (cached) return cached;

    const direct = await this.assignments.directPermissionsForModel(user, context);
    const assignedRoles = await this.assignments.rolesForModel(user, context);
    const baseRoleNames = assignedRoles.map((row) => row.role_name).filter(Boolean).map(normalizeRoleName);
    const expandedRoleNames = Array.from(this.hierarchy.expand(baseRoleNames));
    const rolePerms = await this.assignments.permissionsForRoles(expandedRoleNames, context);

    const resolved = this.compile({ direct, rolePerms, roleNames: expandedRoleNames, assignedRoles });
    if (cacheKey) await this.cache.put(cacheKey, resolved);
    return resolved;
  }

  compile({ direct = [], rolePerms = [], roleNames = [], assignedRoles = [] } = {}) {
    const out = this.empty();
    out.roleNames = roleNames;
    out.assignedRoles = assignedRoles;

    for (const row of [...direct.map((r) => ({ ...r, source: 'direct' })), ...rolePerms.map((r) => ({ ...r, source: 'role' }))]) {
      const name = normalizePermissionName(row.permission_name || row.permission || row.name);
      const effect = effectOf(row.effect);
      const record = { ...row, name, effect };
      const exactMap = effect === 'deny' ? out.denyExact : out.allowExact;
      const wildList = effect === 'deny' ? out.denyWildcards : out.allowWildcards;
      const conditional = effect === 'deny' ? out.denyConditions : out.allowConditions;

      if (row.conditions) conditional.push(record);
      if (isWildcardPattern(name)) wildList.push(record);
      else exactMap.set(name, record);
    }

    return out;
  }

  empty() {
    return {
      allowExact: new Map(),
      denyExact: new Map(),
      allowWildcards: [],
      denyWildcards: [],
      allowConditions: [],
      denyConditions: [],
      roleNames: [],
      assignedRoles: [],
    };
  }

  find(map, ability, effect = 'allow') {
    const normalized = this.matcher.normalize(ability);
    const exact = effect === 'deny' ? map.denyExact.get(normalized) : map.allowExact.get(normalized);
    if (exact) return exact;
    return this.matcher.firstMatch(effect === 'deny' ? map.denyWildcards : map.allowWildcards, normalized, effect);
  }
}

export default PermissionResolver;
