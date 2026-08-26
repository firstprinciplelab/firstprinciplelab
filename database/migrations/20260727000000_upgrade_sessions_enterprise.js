'use strict';

import { resolveSchema } from './_resolve-schema.js';

/**
 * Additive upgrade for installations created by the original session migration.
 * Existing records and legacy indexes remain readable throughout deployment.
 */
export default class UpgradeSessionsEnterprise {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.ensureCollection('sessions');
    await Schema.table('sessions', (collection) => {
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'sessions_idle_expiry' });
      collection.index({ absolute_expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'sessions_absolute_expiry' });
      collection.index({ user_id: 1, updated_at: -1 }, { name: 'sessions_user_activity', sparse: true });
      collection.index({ tenant_id: 1, updated_at: -1 }, { name: 'sessions_tenant_activity', sparse: true });
      collection.index({ 'meta.userId': 1, updated_at: -1 }, { name: 'sessions_legacy_meta_user_activity', sparse: true });
      collection.index({ 'meta.tenantId': 1, updated_at: -1 }, { name: 'sessions_legacy_meta_tenant_activity', sparse: true });
      collection.index({ updated_at: -1 }, { name: 'sessions_updated' });
      collection.index({ version: 1 }, { name: 'sessions_version' });
      collection.index({ format_version: 1 }, { name: 'sessions_format_version' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of [
      'sessions_idle_expiry',
      'sessions_absolute_expiry',
      'sessions_user_activity',
      'sessions_tenant_activity',
      'sessions_legacy_meta_user_activity',
      'sessions_legacy_meta_tenant_activity',
      'sessions_updated',
      'sessions_version',
      'sessions_format_version',
    ]) await Schema.dropIndexIfExists('sessions', name);
  }
}
