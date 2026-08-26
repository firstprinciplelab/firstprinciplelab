'use strict';

import { ensureSecurityCollection, resolveSecuritySchema } from './_resolve-security-schema.js';

export default class CreateSecurityAuditCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSecuritySchema(context, this);
    await ensureSecurityCollection(Schema, 'security_audit');
    await Schema.table('security_audit', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'security_audit_event_identity' });
      collection.index({ stream: 1, sequence: 1 }, { unique: true, sparse: true, name: 'security_audit_chain_sequence' });
      collection.index({ hash: 1 }, { unique: true, sparse: true, name: 'security_audit_chain_hash' });
      collection.index({ occurred_at: -1 }, { name: 'security_audit_timeline' });
      collection.index({ severity: 1, occurred_at: -1 }, { name: 'security_audit_severity_timeline' });
      collection.index({ category: 1, action: 1, occurred_at: -1 }, { name: 'security_audit_category_action' });
      collection.index({ tenant_id: 1, occurred_at: -1 }, { sparse: true, name: 'security_audit_tenant_timeline' });
      collection.index({ tenant_fingerprint: 1, occurred_at: -1 }, { sparse: true, name: 'security_audit_tenant_fingerprint_timeline' });
      collection.index({ actor_fingerprint: 1, occurred_at: -1 }, { sparse: true, name: 'security_audit_actor_timeline' });
      collection.index({ subject_fingerprint: 1, occurred_at: -1 }, { sparse: true, name: 'security_audit_subject_timeline' });
      collection.index({ request_id: 1 }, { sparse: true, name: 'security_audit_request' });
      collection.index({ correlation_id: 1 }, { sparse: true, name: 'security_audit_correlation' });
      collection.index({ incident_id: 1, occurred_at: -1 }, { sparse: true, name: 'security_audit_incident_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'security_audit_expiry' });
    }, { failFast: true });
  }

  async down(context = {}) { await resolveSecuritySchema(context, this).drop('security_audit'); }
}
