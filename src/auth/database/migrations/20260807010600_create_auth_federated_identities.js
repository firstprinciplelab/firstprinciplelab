'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthFederatedIdentities {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_federated_identities');
    await Schema.table('auth_federated_identities', (collection) => {
      collection.index({ provider: 1, provider_subject: 1, tenant_id: 1 }, { unique: true, name: 'auth_federated_provider_subject' });
      collection.index({ user_id: 1, provider: 1 }, { name: 'auth_federated_user_provider' });
      collection.index({ tenant_id: 1, user_id: 1 }, { sparse: true, name: 'auth_federated_tenant_user' });
      collection.index({ revoked_at: 1 }, { sparse: true, name: 'auth_federated_revoked' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_federated_identities', ['auth_federated_provider_subject','auth_federated_user_provider','auth_federated_tenant_user','auth_federated_revoked']); }
}
