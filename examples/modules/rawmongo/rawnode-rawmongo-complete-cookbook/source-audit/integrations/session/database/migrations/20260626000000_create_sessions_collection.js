'use strict';

import { resolveSchema } from './_resolve-schema.js';

/** Fresh-install schema for RawNode Session v3 records. */
export default class CreateSessionsCollection {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('sessions', (collection) => {
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'sessions_idle_expiry' });
      collection.index({ absolute_expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'sessions_absolute_expiry' });
      collection.index({ user_id: 1, updated_at: -1 }, { name: 'sessions_user_activity', sparse: true });
      collection.index({ tenant_id: 1, updated_at: -1 }, { name: 'sessions_tenant_activity', sparse: true });
      collection.index({ updated_at: -1 }, { name: 'sessions_updated' });
      collection.index({ version: 1 }, { name: 'sessions_version' });
      collection.index({ format_version: 1 }, { name: 'sessions_format_version' });
    });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.drop('sessions');
  }
}
