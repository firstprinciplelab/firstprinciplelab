'use strict';

import { Schema } from '../../src/index.js';

export default class CreatePermissionsCollection {
  async up() {
    await Schema.create('permissions', (collection) => {
      collection.index({ name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'permissions_unique_scope' });
      collection.index('guard');
      collection.index('group');
      collection.index('tags');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('system');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('permissions'); }
}
