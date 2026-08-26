'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthDevices {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_devices');
    await Schema.table('auth_devices', (collection) => {
      collection.index({ user_id: 1, id: 1 }, { unique: true, name: 'auth_devices_user_device' });
      collection.index({ user_id: 1, revoked_at: 1, last_seen_at: -1 }, { name: 'auth_devices_user_activity' });
      collection.index({ tenant_id: 1, revoked_at: 1, last_seen_at: -1 }, { sparse: true, name: 'auth_devices_tenant_activity' });
      collection.index({ trust_expires_at: 1 }, { sparse: true, name: 'auth_devices_trust_expiry' });
      collection.index({ fingerprint: 1 }, { sparse: true, name: 'auth_devices_fingerprint' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_devices', ['auth_devices_user_device','auth_devices_user_activity','auth_devices_tenant_activity','auth_devices_trust_expiry','auth_devices_fingerprint']); }
}
