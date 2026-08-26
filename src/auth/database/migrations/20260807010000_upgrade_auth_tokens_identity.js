'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class UpgradeAuthTokensIdentity {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_tokens');
    await Schema.table('auth_tokens', (collection) => {
      collection.index({ user_id: 1, type: 1, revoked_at: 1, created_at: -1 }, { name: 'auth_tokens_user_type_state' });
      collection.index({ family_id: 1, generation: 1 }, { sparse: true, name: 'auth_tokens_family_generation' });
      collection.index({ parent_id: 1 }, { sparse: true, name: 'auth_tokens_parent' });
      collection.index({ tenant_id: 1, user_id: 1, revoked_at: 1 }, { sparse: true, name: 'auth_tokens_tenant_user_state' });
      collection.index({ device_id: 1, revoked_at: 1 }, { sparse: true, name: 'auth_tokens_device_state' });
      collection.index({ expires_at: 1 }, { sparse: true, name: 'auth_tokens_expiry' });
      collection.index({ idle_expires_at: 1 }, { sparse: true, name: 'auth_tokens_idle_expiry' });
      collection.index({ security_stamp: 1, revoked_at: 1 }, { sparse: true, name: 'auth_tokens_security_stamp' });
      collection.index({ token_hash: 1 }, { sparse: true, name: 'auth_tokens_hash_lookup' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_tokens', ['auth_tokens_user_type_state','auth_tokens_family_generation','auth_tokens_parent','auth_tokens_tenant_user_state','auth_tokens_device_state','auth_tokens_expiry','auth_tokens_idle_expiry','auth_tokens_security_stamp','auth_tokens_hash_lookup']); }
}
