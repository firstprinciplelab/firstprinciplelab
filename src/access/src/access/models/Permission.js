'use strict';

import { Model } from '#rawmongo';
import { normalizePermissionName } from '../support/normalize.js';

export class Permission extends Model {
  static timestamps = true;
  static strict = false;
  static softDeletes = true;

  static get collectionName() { return 'permissions'; }

  static get schema() {
    return {
      name: { type: String, required: true, trim: true, lowercase: true },
      slug: { type: String, required: true, trim: true, lowercase: true },
      guard: { type: String, required: true, default: 'web' },
      tenant_id: { type: String, default: null },
      team_id: { type: String, default: null },
      description: { type: String, default: '' },
      group: { type: String, default: null },
      tags: { type: Array, default: [] },
      metadata: { type: Object, default: {} },
      conditions: { type: Object, default: null },
      system: { type: Boolean, default: false },
      starts_at: { type: Date, default: null },
      expires_at: { type: Date, default: null },
      deleted_at: { type: Date, default: null },
    };
  }

  static findByName(name, guard = 'web', scope = {}) {
    return this.query()
      .where('name', normalizePermissionName(name))
      .where('guard', guard)
      .where('tenant_id', scope.tenant_id ?? scope.tenantId ?? null)
      .where('team_id', scope.team_id ?? scope.teamId ?? null)
      .first();
  }
}

Model.register(Permission);
export default Permission;
