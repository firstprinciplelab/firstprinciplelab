'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreateSessionRegistryCollection {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.ensureCollection('session_registry');
    await Schema.table('session_registry', (collection) => {
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'session_registry_expiry' });
      collection.index({ user_id: 1, last_activity_at: -1 }, { name: 'session_registry_user_activity', sparse: true });
      collection.index({ tenant_id: 1, last_activity_at: -1 }, { name: 'session_registry_tenant_activity', sparse: true });
      collection.index({ last_activity_at: -1 }, { name: 'session_registry_activity' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.drop('session_registry');
  }
}
