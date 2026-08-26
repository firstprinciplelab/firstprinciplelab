'use strict';

import BaseRepository from './BaseRepository.js';
import { normalizeGuard, normalizeNullableId, normalizeRoleName, sanitizeObject } from '../support/normalize.js';

export class RoleRepository extends BaseRepository {
  constructor(options = {}) {
    super({ ...options, collection: options.collection || options.config?.collections?.roles || 'roles' });
    this.config = options.config || {};
  }

  normalize(data = {}) {
    const guard = normalizeGuard(data.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards);
    return sanitizeObject({
      name: normalizeRoleName(data.name || data.role),
      slug: normalizeRoleName(data.slug || data.name || data.role),
      guard,
      tenant_id: normalizeNullableId(data.tenant_id ?? data.tenantId),
      team_id: normalizeNullableId(data.team_id ?? data.teamId),
      description: data.description || '',
      parents: Array.isArray(data.parents) ? data.parents.map(normalizeRoleName) : [],
      metadata: data.metadata || {},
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
      name: normalizeRoleName(name),
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(scope.tenant_id ?? scope.tenantId),
      team_id: normalizeNullableId(scope.team_id ?? scope.teamId),
      deleted_at: null,
    });
  }

  async findManyByNames(names, guard = null, scope = {}) {
    const normalized = (Array.isArray(names) ? names : [names]).filter(Boolean).map(normalizeRoleName);
    if (!normalized.length) return [];
    return this.find({
      name: { $in: normalized },
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      deleted_at: null,
    });
  }
}

export default RoleRepository;
