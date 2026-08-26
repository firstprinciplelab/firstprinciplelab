'use strict';

import { Model } from '#rawmongo';
import { normalizeRoleName } from '../support/normalize.js';

export class Role extends Model {
  static timestamps = true;
  static strict = false;
  static softDeletes = true;

  static get collectionName() { return 'roles'; }

  static get schema() {
    return {
      name: { type: String, required: true, trim: true, lowercase: true },
      slug: { type: String, required: true, trim: true, lowercase: true },
      guard: { type: String, required: true, default: 'web' },
      tenant_id: { type: String, default: null },
      team_id: { type: String, default: null },
      description: { type: String, default: '' },
      parents: { type: Array, default: [] },
      metadata: { type: Object, default: {} },
      system: { type: Boolean, default: false },
      starts_at: { type: Date, default: null },
      expires_at: { type: Date, default: null },
      deleted_at: { type: Date, default: null },
    };
  }

  static findByName(name, guard = 'web', scope = {}) {
    return this.query()
      .where('name', normalizeRoleName(name))
      .where('guard', guard)
      .where('tenant_id', scope.tenant_id ?? scope.tenantId ?? null)
      .where('team_id', scope.team_id ?? scope.teamId ?? null)
      .first();
  }

  async givePermissionTo(permission, options = {}) {
    const access = options.access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    await access.permissions.create({ name: permission, guard: options.guard || this.get?.('guard') || this.guard || 'web' });
    await access.assignments.givePermissionToRole(this, permission, { ...options, guard: options.guard || this.get?.('guard') || this.guard || 'web' });
    await access.invalidateRole(this);
    return this;
  }

  async revokePermissionTo(permission, options = {}) {
    const access = options.access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    await access.assignments.revokePermissionFromRole(this, permission, options);
    await access.invalidateRole(this);
    return this;
  }
}

Model.register(Role);
export default Role;
