
'use strict';

import { performance } from 'node:perf_hooks';
import AccessContext from './AccessContext.js';
import AccessDecision from './AccessDecision.js';
import AccessResponse from './AccessResponse.js';
import { AccessDeniedError } from './AccessError.js';
import { modelId, normalizeGuard, normalizePermissionName, normalizeRoleName } from './support/normalize.js';


function normalizeRoleList(value) {
  const source = value instanceof Set
    ? Array.from(value)
    : (Array.isArray(value) ? value : String(value ?? '').split(/[|,]/g));

  const out = [];
  const seen = new Set();
  for (const entry of source.flat ? source.flat(Infinity) : source) {
    const role = normalizeRoleName(entry?.role_name ?? entry?.role ?? entry?.name ?? entry);
    if (!role || seen.has(role)) continue;
    seen.add(role);
    out.push(role);
  }
  return out;
}

function resolvedRoleNames(map) {
  const names = normalizeRoleList(map?.roleNames || []);
  for (const row of map?.assignedRoles || []) {
    const role = normalizeRoleName(row?.role_name ?? row?.role ?? row?.name);
    if (role && !names.includes(role)) names.push(role);
  }
  return names;
}

async function evaluateCondition(condition, { user, subject, context, ability }) {
  if (!condition) return true;
  if (typeof condition === 'function') return (await condition({ user, subject, context, ability })) === true;
  if (Array.isArray(condition)) {
    for (const entry of condition) if (!(await evaluateCondition(entry, { user, subject, context, ability }))) return false;
    return true;
  }
  if (typeof condition !== 'object') return false;

  if (condition.owner === true || condition.ownerOnly === true) {
    const owner = subject?.user_id ?? subject?.userId ?? subject?.owner_id ?? subject?.ownerId ?? subject?.get?.('user_id') ?? subject?.get?.('owner_id');
    if (String(owner ?? '') !== String(modelId(user) ?? '')) return false;
  }

  if (condition.tenant === true || condition.tenantMatch === true) {
    const tenant = subject?.tenant_id ?? subject?.tenantId ?? subject?.get?.('tenant_id');
    if (String(tenant ?? '') !== String(context.tenantId ?? '')) return false;
  }

  if (condition.env && ![].concat(condition.env).includes(process.env.APP_ENV || process.env.NODE_ENV || 'development')) return false;
  if (condition.method && ![].concat(condition.method).map((m) => String(m).toUpperCase()).includes(String(context.method || '').toUpperCase())) return false;
  if (condition.pathPrefix && !String(context.path || '').startsWith(String(condition.pathPrefix))) return false;
  if (condition.after && Date.now() < new Date(condition.after).getTime()) return false;
  if (condition.before && Date.now() > new Date(condition.before).getTime()) return false;
  return true;
}

class ScopedAccess {
  constructor(manager, user, context = {}) {
    this.manager = manager;
    this.user = user;
    this.context = context;
  }
  guard(guard) { return new ScopedAccess(this.manager, this.user, { ...this.context, guard }); }
  tenant(tenantId) { return new ScopedAccess(this.manager, this.user, { ...this.context, tenantId }); }
  team(teamId) { return new ScopedAccess(this.manager, this.user, { ...this.context, teamId }); }
  contextWith(context) { return new ScopedAccess(this.manager, this.user, { ...this.context, ...context }); }
  can(ability, subject = null, context = {}) { return this.manager.can(this.user, ability, subject, { ...this.context, ...context }); }
  inspect(ability, subject = null, context = {}) { return this.manager.inspect(this.user, ability, subject, { ...this.context, ...context }); }
  authorize(ability, subject = null, context = {}) { return this.manager.authorize(this.user, ability, subject, { ...this.context, ...context }); }
}

class RoleBuilder {
  constructor(manager, name, options = {}) { this.manager = manager; this.name = normalizeRoleName(name); this.options = options; }
  async create(extra = {}) { return this.manager.roles.create({ name: this.name, ...this.options, ...extra }); }
  async allow(permission, extra = {}) { const role = await this.create(); await this.manager.permissions.create({ name: permission, guard: this.options.guard || role.guard }); await this.manager.assignments.givePermissionToRole(role, permission, { ...this.options, ...extra, effect: 'allow' }); await this.manager.invalidateRole(role); return this; }
  async deny(permission, extra = {}) { const role = await this.create(); await this.manager.permissions.create({ name: permission, guard: this.options.guard || role.guard }); await this.manager.assignments.givePermissionToRole(role, permission, { ...this.options, ...extra, effect: 'deny' }); await this.manager.invalidateRole(role); return this; }
  async givePermissionTo(permission, extra = {}) { return this.allow(permission, extra); }
}

class PermissionBuilder {
  constructor(manager, name, options = {}) { this.manager = manager; this.data = { name: normalizePermissionName(name), ...options }; }
  group(group) { this.data.group = group; return this; }
  description(description) { this.data.description = description; return this; }
  tag(tag) { this.data.tags = Array.from(new Set([...(this.data.tags || []), tag])); return this; }
  metadata(metadata) { this.data.metadata = { ...(this.data.metadata || {}), ...(metadata || {}) }; return this; }
  conditions(conditions) { this.data.conditions = conditions; return this; }
  async save() { return this.manager.permissions.create(this.data); }
  then(resolve, reject) { return this.save().then(resolve, reject); }
}

export class AccessManager {
  constructor(config = {}, deps = {}) {
    this.config = config || {};
    this.deps = deps || {};
    this.roles = deps.roles;
    this.permissions = deps.permissions;
    this.assignments = deps.assignments;
    this.resolver = deps.resolver;
    this.matcher = deps.matcher;
    this.hierarchy = deps.hierarchy;
    this.cache = deps.cache;
    this.audit = deps.audit;
    this.metrics = deps.metrics;
    this.policies = deps.policies;
    this.gateIntegrated = false;
  }

  for(user, context = {}) { return new ScopedAccess(this, user, context); }
  role(name, options = {}) { return new RoleBuilder(this, name, { guard: options.guard || this.config.defaults?.guard || 'web', ...options }); }
  permission(name, options = {}) { return new PermissionBuilder(this, name, { guard: options.guard || this.config.defaults?.guard || 'web', ...options }); }
  policy(model, Policy) { this.policies.register(model, Policy); return this; }

  async can(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, context);
    return decision.allowed;
  }

  async cannot(user, ability, subject = null, context = {}) { return !(await this.can(user, ability, subject, context)); }

  async authorize(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, context);
    if (decision.allowed) return true;
    throw new AccessDeniedError('This action is unauthorized.', { details: decision.toJSON() });
  }

  async response(user, ability, subject = null, context = {}) {
    return AccessResponse.from(await this.inspect(user, ability, subject, context));
  }

  async inspect(user, ability, subject = null, inputContext = {}) {
    const started = performance.now();
    const normalizedAbility = normalizePermissionName(ability);
    const context = AccessContext.from(inputContext, {
      user,
      actor: user,
      guard: normalizeGuard(inputContext.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
    });

    try {
      if (!user) return await this._finish(AccessDecision.deny('guest', { ability: normalizedAbility, user, subject, context }), started);

      // Resolve assignments once and share the same map with the super-admin,
      // deny, and allow checks. The previous flow resolved roles for super-admin
      // and then resolved the complete permission map again.
      const map = await this.resolver.resolve(user, context);
      const superDecision = await this._superAdmin(user, normalizedAbility, subject, context, map);
      if (superDecision) return await this._finish(superDecision, started);

      const denied = await this._matchedAllowed(map, normalizedAbility, 'deny', user, subject, context);
      if (denied) return await this._finish(AccessDecision.deny('explicit_deny', { ability: normalizedAbility, user, subject, context, source: denied.source || 'permission', matched: denied }), started);

      const allowed = await this._matchedAllowed(map, normalizedAbility, 'allow', user, subject, context);
      if (allowed) return await this._finish(AccessDecision.allow('permission_allowed', { ability: normalizedAbility, user, subject, context, source: allowed.source || 'permission', matched: allowed }), started);

      const policy = await this.policies.inspect(user, normalizedAbility, subject, context);
      if (policy) {
        return await this._finish(policy.allowed
          ? AccessDecision.allow('policy_allowed', { ability: normalizedAbility, user, subject, context, source: policy.source })
          : AccessDecision.deny('policy_denied', { ability: normalizedAbility, user, subject, context, source: policy.source }), started);
      }

      return await this._finish(AccessDecision.deny('unknown_permission', { ability: normalizedAbility, user, subject, context }), started);
    } catch (error) {
      this.metrics?.inc?.('errors_total', { code: error?.code || error?.name || 'error' });
      throw error;
    }
  }

  async gateInspect(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, { ...context, gate: true });
    return decision.reason === 'unknown_permission' ? undefined : decision.allowed;
  }

  async assignRole(user, role, options = {}) { const out = await this.assignments.assignRole(user, role, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:assigned', { target: user, new_value: role }, AccessContext.from(options)); return out; }
  async removeRole(user, role, options = {}) { const out = await this.assignments.removeRole(user, role, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:removed', { target: user, old_value: role }, AccessContext.from(options)); return out; }
  async syncRoles(user, roles, options = {}) { const out = await this.assignments.syncRoles(user, roles, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:synced', { target: user, new_value: roles }, AccessContext.from(options)); return out; }
  async givePermissionTo(user, permission, options = {}) { const out = await this.assignments.givePermissionTo(user, permission, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:granted', { target: user, new_value: permission }, AccessContext.from(options)); return out; }
  async revokePermissionTo(user, permission, options = {}) { const out = await this.assignments.revokePermissionTo(user, permission, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:revoked', { target: user, old_value: permission }, AccessContext.from(options)); return out; }
  async syncPermissions(user, permissions, options = {}) { const out = await this.assignments.syncPermissions(user, permissions, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:synced', { target: user, new_value: permissions }, AccessContext.from(options)); return out; }

  _roleContext(user, options = {}) {
    return AccessContext.from(options, {
      user,
      actor: user,
      guard: normalizeGuard(
        options.guard || this.config.defaults?.guard || 'web',
        'web',
        this.config.guards,
      ),
    });
  }

  async _resolvedRoleNames(user, options = {}) {
    if (!user) return { context: this._roleContext(user, options), names: [] };

    const context = this._roleContext(user, options);
    if (this.resolver && typeof this.resolver.resolve === 'function') {
      const map = await this.resolver.resolve(user, context);
      return { context, names: resolvedRoleNames(map) };
    }

    // Compatibility fallback for custom AccessManager constructions that do not
    // provide a PermissionResolver. One repository query still serves the whole
    // hasRole/hasAnyRole/hasAllRoles decision.
    const rows = await this.assignments.rolesForModel(user, context);
    return { context, names: normalizeRoleList(rows) };
  }

  _roleMatches(currentRoles, requestedRole) {
    const role = normalizeRoleName(requestedRole);
    if (!role) return false;
    if (this.hierarchy && typeof this.hierarchy.has === 'function') {
      return this.hierarchy.has(currentRoles, role);
    }
    return currentRoles.includes(role);
  }

  async hasRole(user, role, options = {}) {
    if (!user) return false;
    const requested = normalizeRoleName(role);
    if (!requested) return false;
    const { names } = await this._resolvedRoleNames(user, options);
    return this._roleMatches(names, requested);
  }

  async hasAnyRole(user, roles, options = {}) {
    if (!user) return false;
    const requested = normalizeRoleList(roles);
    if (!requested.length) return false;
    const { names } = await this._resolvedRoleNames(user, options);
    return requested.some((role) => this._roleMatches(names, role));
  }

  async hasAllRoles(user, roles, options = {}) {
    if (!user) return false;
    const requested = normalizeRoleList(roles);
    if (!requested.length) return false;
    const { names } = await this._resolvedRoleNames(user, options);
    return requested.every((role) => this._roleMatches(names, role));
  }
  async getAllPermissions(user, options = {}) { const map = await this.resolver.resolve(user, { ...options, guard: options.guard || this.config.defaults?.guard || 'web' }); return Array.from(new Set([...map.allowExact.keys(), ...map.allowWildcards.map((r) => r.name)])); }
  async hasPermissionTo(user, permission, options = {}) { return this.can(user, permission, null, options); }

  extendUser(UserClass) {
    const manager = this;
    const methods = {
      assignRole(role, options) { return manager.assignRole(this, role, options); },
      removeRole(role, options) { return manager.removeRole(this, role, options); },
      syncRoles(roles, options) { return manager.syncRoles(this, roles, options); },
      hasRole(role, options) { return manager.hasRole(this, role, options); },
      hasAnyRole(roles, options) { return manager.hasAnyRole(this, roles, options); },
      hasAllRoles(roles, options) { return manager.hasAllRoles(this, roles, options); },
      givePermissionTo(permission, options) { return manager.givePermissionTo(this, permission, options); },
      revokePermissionTo(permission, options) { return manager.revokePermissionTo(this, permission, options); },
      syncPermissions(permissions, options) { return manager.syncPermissions(this, permissions, options); },
      hasPermissionTo(permission, options) { return manager.hasPermissionTo(this, permission, options); },
      getAllPermissions(options) { return manager.getAllPermissions(this, options); },
      can(ability, subject = null, options = {}) { return manager.can(this, ability, subject, options); },
      cannot(ability, subject = null, options = {}) { return manager.cannot(this, ability, subject, options); },
      authorize(ability, subject = null, options = {}) { return manager.authorize(this, ability, subject, options); },
    };
    for (const [name, fn] of Object.entries(methods)) if (!UserClass.prototype[name]) Object.defineProperty(UserClass.prototype, name, { value: fn, configurable: true });
    return UserClass;
  }

  async syncDefaults() {
    const seed = this.config.defaultsSeed || {};
    for (const role of seed.roles || []) await this.roles.create(role);
    for (const permission of seed.permissions || []) await this.permissions.create(permission);
    for (const rp of seed.rolePermissions || []) await this.role(rp.role, { guard: rp.guard }).allow(rp.permission, rp);
    return { ok: true };
  }

  async invalidateUser(user, context = {}) { return this.cache?.bumpFor?.(user, { guard: context.guard || this.config.defaults?.guard || 'web', tenantId: context.tenantId, teamId: context.teamId }); }
  async invalidateRole(role) { await this.cache?.clear?.(); await this.audit?.record?.('access:cache:invalidated', { target: role }, null); }

  async _matchedAllowed(map, ability, effect, user, subject, context) {
    const match = this.resolver.find(map, ability, effect);
    if (match && await evaluateCondition(match.conditions, { user, subject, context, ability })) return match;
    const conditional = effect === 'deny' ? map.denyConditions : map.allowConditions;
    for (const record of conditional) {
      if (this.matcher.matches(record.name, ability) && await evaluateCondition(record.conditions, { user, subject, context, ability })) return record;
    }
    return null;
  }

  async _superAdmin(user, ability, subject, context, resolvedMap = null) {
    const cfg = this.config.superAdmin || {};
    if (cfg.enabled === false) return null;
    const role = cfg.role || 'super-admin';
    const permission = cfg.permission || 'system.**';
    const names = resolvedMap ? resolvedRoleNames(resolvedMap) : null;
    const hasRole = names
      ? this._roleMatches(names, role)
      : await this.hasRole(user, role, context).catch(() => false);
    const matchesPermission = this.matcher.matches(permission, ability) || permission === '*';
    if (hasRole && matchesPermission) {
      return AccessDecision.allow('super_admin', { ability, user, subject, context, source: 'super_admin' });
    }
    return null;
  }

  async _finish(decision, started) {
    const elapsed = performance.now() - started;
    this.metrics?.decision?.(decision);
    this.metrics?.timing?.('check_duration_ms', elapsed, { reason: decision.reason });
    if (elapsed > (this.config.metrics?.slowMs || 20)) this.metrics?.inc?.('slow_checks_total', { reason: decision.reason });

    // Presentation-only checks can explicitly disable durable audit dispatch.
    // Middleware/controller authorization remains audited by default.
    if (decision?.context?.audit !== false) await this.audit?.decision?.(decision);
    return decision;
  }
}

export default AccessManager;