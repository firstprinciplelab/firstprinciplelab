'use strict';

import BaseRepository from './BaseRepository.js';
import { normalizeGuard, normalizeNullableId, normalizePermissionName, sanitizeObject } from '../support/normalize.js';

export class PermissionRepository extends BaseRepository {
  constructor(options = {}) {
    super({ ...options, collection: options.collection || options.config?.collections?.permissions || 'permissions' });
    this.config = options.config || {};
  }

  normalize(data = {}) {
    const guard = normalizeGuard(data.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards);
    return sanitizeObject({
      name: normalizePermissionName(data.name || data.permission),
      slug: normalizePermissionName(data.slug || data.name || data.permission),
      guard,
      tenant_id: normalizeNullableId(data.tenant_id ?? data.tenantId),
      team_id: normalizeNullableId(data.team_id ?? data.teamId),
      description: data.description || '',
      group: data.group || null,
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      metadata: data.metadata || {},
      conditions: data.conditions || null,
      system: data.system === true,
      starts_at: data.starts_at || null,
      expires_at: data.expires_at || null,
      deleted_at: data.deleted_at || null,
    });
  }

  async create(data = {}) {
    const doc = this.normalize(data);
    const existing = await this.findByName(doc.name, doc.guard, doc);
    if (existing) return existing;
    return this.insert(doc);
  }

  async findByName(name, guard = null, scope = {}) {
    return this.first({
      name: normalizePermissionName(name),
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(scope.tenant_id ?? scope.tenantId),
      team_id: normalizeNullableId(scope.team_id ?? scope.teamId),
      deleted_at: null,
    });
  }
}

export default PermissionRepository;
