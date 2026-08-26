'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthPasskeys {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_passkeys');
    await Schema.table('auth_passkeys', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'auth_passkeys_credential' });
      collection.index({ user_id: 1, revoked_at: 1, last_used_at: -1 }, { name: 'auth_passkeys_user_activity' });
      collection.index({ tenant_id: 1, user_id: 1, revoked_at: 1 }, { sparse: true, name: 'auth_passkeys_tenant_user' });
      collection.index({ aaguid: 1 }, { sparse: true, name: 'auth_passkeys_aaguid' });
      collection.index({ backup_state: 1, updated_at: -1 }, { name: 'auth_passkeys_backup_state' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_passkeys', ['auth_passkeys_credential','auth_passkeys_user_activity','auth_passkeys_tenant_user','auth_passkeys_aaguid','auth_passkeys_backup_state']); }
}
