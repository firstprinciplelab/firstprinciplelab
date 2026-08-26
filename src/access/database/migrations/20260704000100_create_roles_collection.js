'use strict';

import { Schema } from '../../src/index.js';

export default class CreateRolesCollection {
  async up() {
    await Schema.create('roles', (collection) => {
      collection.index({ name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'roles_unique_scope' });
      collection.index('guard');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('system');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('roles'); }
}
