'use strict';

import BaseRepository from './BaseRepository.js';
import { effectOf, isActiveWindow, modelId, modelType, normalizeGuard, normalizeNullableId, normalizePermissionName, normalizeRoleName, sanitizeObject, scopeMatches } from '../support/normalize.js';

export class AssignmentRepository {
  constructor({ app = null, db = null, config = {}, logger = console } = {}) {
    this.app = app;
    this.db = db;
    this.config = config;
    this.logger = logger;
    const collections = config.collections || {};
    this.modelRoles = new BaseRepository({ app, db, logger, collection: collections.modelRoles || 'model_roles' });
    this.modelPermissions = new BaseRepository({ app, db, logger, collection: collections.modelPermissions || 'model_permissions' });
    this.rolePermissions = new BaseRepository({ app, db, logger, collection: collections.rolePermissions || 'role_permissions' });
  }

  identity(model, options = {}) {
    const id = normalizeNullableId(options.modelId ?? modelId(model));
    if (!id) throw new Error('Access assignment target must have an id or _id.');
    return {
      model_type: options.modelType || modelType(model, this.config.defaults?.modelType || 'User'),
      model_id: id,
    };
  }

  scope(options = {}) {
    return {
      guard: normalizeGuard(options.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(options.tenant_id ?? options.tenantId),
      team_id: normalizeNullableId(options.team_id ?? options.teamId),
    };
  }

  async assignRole(model, role, options = {}) {
    const doc = sanitizeObject({
      ...this.identity(model, options),
      ...this.scope(options),
      role_id: normalizeNullableId(options.role_id ?? role?._id ?? role?.id),
      role_name: normalizeRoleName(role?.name || role),
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.modelRoles.first({ ...this.identity(model, options), ...this.scope(options), role_name: doc.role_name, deleted_at: null });
    if (existing) return existing;
    const inserted = await this.modelRoles.insert(doc);
    return inserted;
  }

  async removeRole(model, role, options = {}) {
    return this.modelRoles.archive({ ...this.identity(model, options), ...this.scope(options), role_name: normalizeRoleName(role?.name || role), deleted_at: null });
  }

  async syncRoles(model, roles = [], options = {}) {
    await this.modelRoles.archive({ ...this.identity(model, options), ...this.scope(options), deleted_at: null });
    const out = [];
    for (const role of roles) out.push(await this.assignRole(model, role, options));
    return out;
  }

  async rolesForModel(model, context = {}) {
    const now = new Date();
    const rows = await this.modelRoles.find({ ...this.identity(model, context), guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }

  async givePermissionTo(model, permission, options = {}) {
    const doc = sanitizeObject({
      ...this.identity(model, options),
      ...this.scope(options),
      permission_id: normalizeNullableId(options.permission_id ?? permission?._id ?? permission?.id),
      permission_name: normalizePermissionName(permission?.name || permission),
      effect: effectOf(options.effect, 'allow'),
      conditions: options.conditions || null,
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.modelPermissions.first({ ...this.identity(model, options), ...this.scope(options), permission_name: doc.permission_name, effect: doc.effect, deleted_at: null });
    if (existing) return existing;
    return this.modelPermissions.insert(doc);
  }

  async revokePermissionTo(model, permission, options = {}) {
    return this.modelPermissions.archive({ ...this.identity(model, options), ...this.scope(options), permission_name: normalizePermissionName(permission?.name || permission), deleted_at: null });
  }

  async syncPermissions(model, permissions = [], options = {}) {
    await this.modelPermissions.archive({ ...this.identity(model, options), ...this.scope(options), deleted_at: null });
    const out = [];
    for (const permission of permissions) out.push(await this.givePermissionTo(model, permission, options));
    return out;
  }

  async directPermissionsForModel(model, context = {}) {
    const now = new Date();
    const rows = await this.modelPermissions.find({ ...this.identity(model, context), guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }

  async givePermissionToRole(role, permission, options = {}) {
    const roleName = normalizeRoleName(role?.name || role);
    const doc = sanitizeObject({
      ...this.scope(options),
      role_id: normalizeNullableId(options.role_id ?? role?._id ?? role?.id),
      role_name: roleName,
      permission_id: normalizeNullableId(options.permission_id ?? permission?._id ?? permission?.id),
      permission_name: normalizePermissionName(permission?.name || permission),
      effect: effectOf(options.effect, 'allow'),
      conditions: options.conditions || null,
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.rolePermissions.first({ role_name: roleName, ...this.scope(options), permission_name: doc.permission_name, effect: doc.effect, deleted_at: null });
    if (existing) return existing;
    return this.rolePermissions.insert(doc);
  }

  async revokePermissionFromRole(role, permission, options = {}) {
    return this.rolePermissions.archive({ role_name: normalizeRoleName(role?.name || role), ...this.scope(options), permission_name: normalizePermissionName(permission?.name || permission), deleted_at: null });
  }

  async permissionsForRoles(roleNames = [], context = {}) {
    const normalized = (Array.isArray(roleNames) ? roleNames : [roleNames]).filter(Boolean).map(normalizeRoleName);
    if (!normalized.length) return [];
    const now = new Date();
    const rows = await this.rolePermissions.find({ role_name: { $in: normalized }, guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }
}

export default AssignmentRepository;
