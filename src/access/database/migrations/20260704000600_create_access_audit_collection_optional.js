'use strict';

import { Schema } from '../../src/index.js';

export default class CreateAccessAuditCollectionOptional {
  async up() {
    await Schema.create('access_audit', (collection) => {
      collection.index('action');
      collection.index('actor_id');
      collection.index('actor_type');
      collection.index('target_id');
      collection.index('target_type');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('request_id');
      collection.index('created_at');
    });
  }

  async down() { await Schema.drop('access_audit'); }
}
