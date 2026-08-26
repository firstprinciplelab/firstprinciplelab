'use strict';

import { Schema } from '../../src/index.js';

export default class CreateModelPermissionsCollection {
  async up() {
    await Schema.create('model_permissions', (collection) => {
      collection.index({ model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'model_permissions_lookup' });
      collection.index({ model_type: 1, model_id: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'model_permissions_unique_assignment' });
      collection.index('permission_name');
      collection.index('permission_id');
      collection.index('effect');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('model_permissions'); }
}
