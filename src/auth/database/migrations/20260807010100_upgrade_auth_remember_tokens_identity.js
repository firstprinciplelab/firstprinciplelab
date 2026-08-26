'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class UpgradeAuthRememberTokensIdentity {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_remember_tokens');
    await Schema.table('auth_remember_tokens', (collection) => {
      collection.index({ user_id: 1, revoked_at: 1, updated_at: -1 }, { name: 'auth_remember_user_state' });
      collection.index({ family_id: 1, generation: 1 }, { sparse: true, name: 'auth_remember_family_generation' });
      collection.index({ expires_at: 1 }, { sparse: true, name: 'auth_remember_expiry' });
      collection.index({ fingerprint: 1, revoked_at: 1 }, { sparse: true, name: 'auth_remember_fingerprint_state' });
      collection.index({ validator_hash: 1 }, { sparse: true, name: 'auth_remember_validator_lookup' });
      collection.index({ previous_validator_hash: 1 }, { sparse: true, name: 'auth_remember_previous_validator' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_remember_tokens', ['auth_remember_user_state','auth_remember_family_generation','auth_remember_expiry','auth_remember_fingerprint_state','auth_remember_validator_lookup','auth_remember_previous_validator']); }
}
