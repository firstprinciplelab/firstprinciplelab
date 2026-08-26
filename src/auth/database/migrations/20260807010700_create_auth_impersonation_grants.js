'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthImpersonationGrants {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_impersonation_grants');
    await Schema.table('auth_impersonation_grants', (collection) => {
      collection.index({ actor_id: 1, subject_id: 1, created_at: -1 }, { name: 'auth_impersonation_actor_subject' });
      collection.index({ tenant_id: 1, created_at: -1 }, { sparse: true, name: 'auth_impersonation_tenant_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'auth_impersonation_expiry' });
      collection.index({ revoked_at: 1 }, { sparse: true, name: 'auth_impersonation_revoked' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_impersonation_grants', ['auth_impersonation_actor_subject','auth_impersonation_tenant_timeline','auth_impersonation_expiry','auth_impersonation_revoked']); }
}
