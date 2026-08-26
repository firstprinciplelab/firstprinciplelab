'use strict';

import { Schema } from '../../src/index.js';

export default class CreateModelRolesCollection {
  async up() {
    await Schema.create('model_roles', (collection) => {
      collection.index({ model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'model_roles_lookup' });
      collection.index({ model_type: 1, model_id: 1, role_name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'model_roles_unique_assignment' });
      collection.index('role_name');
      collection.index('role_id');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('model_roles'); }
}
