'use strict';

import { ensureSecurityCollection, resolveSecuritySchema } from './_resolve-security-schema.js';

export default class CreateSecurityQuarantineCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSecuritySchema(context, this);
    await ensureSecurityCollection(Schema, 'security_quarantine');
    await Schema.table('security_quarantine', (collection) => {
      collection.index({ tenant_id: 1, type: 1, fingerprint: 1 }, { unique: true, name: 'security_quarantine_scope' });
      collection.index({ type: 1, severity: 1, created_at: -1 }, { name: 'security_quarantine_type_severity' });
      collection.index({ incident_id: 1, created_at: -1 }, { sparse: true, name: 'security_quarantine_incident' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'security_quarantine_expiry' });
      collection.index({ released_at: 1 }, { sparse: true, name: 'security_quarantine_released' });
    }, { failFast: true });
  }

  async down(context = {}) { await resolveSecuritySchema(context, this).drop('security_quarantine'); }
}
