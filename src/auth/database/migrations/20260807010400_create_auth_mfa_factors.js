'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthMfaFactors {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_mfa_factors');
    await Schema.table('auth_mfa_factors', (collection) => {
      collection.index({ user_id: 1, type: 1, state: 1 }, { name: 'auth_mfa_user_type_state' });
      collection.index({ tenant_id: 1, user_id: 1, state: 1 }, { sparse: true, name: 'auth_mfa_tenant_user_state' });
      collection.index({ state: 1, created_at: 1 }, { name: 'auth_mfa_pending_state' });
      collection.index({ credential: 1 }, { sparse: true, name: 'auth_mfa_credential' });
      collection.index({ revoked_at: 1 }, { sparse: true, name: 'auth_mfa_revoked' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_mfa_factors', ['auth_mfa_user_type_state','auth_mfa_tenant_user_state','auth_mfa_pending_state','auth_mfa_credential','auth_mfa_revoked']); }
}
