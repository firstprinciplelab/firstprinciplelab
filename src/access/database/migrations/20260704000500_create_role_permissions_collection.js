'use strict';

import { Schema } from '../../src/index.js';

export default class CreateRolePermissionsCollection {
  async up() {
    await Schema.create('role_permissions', (collection) => {
      collection.index({ role_name: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'role_permissions_lookup' });
      collection.index({ role_name: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'role_permissions_unique_assignment' });
      collection.index('role_id');
      collection.index('permission_id');
      collection.index('permission_name');
      collection.index('effect');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('role_permissions'); }
}
