'use strict';

import { ensureSecurityCollection, resolveSecuritySchema } from './_resolve-security-schema.js';

export default class CreateSecurityIncidentsCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSecuritySchema(context, this);
    await ensureSecurityCollection(Schema, 'security_incidents');
    await Schema.table('security_incidents', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'security_incidents_identity' });
      collection.index({ status: 1, severity: 1, updated_at: -1 }, { name: 'security_incidents_active_queue' });
      collection.index({ tenant_id: 1, status: 1, updated_at: -1 }, { name: 'security_incidents_tenant_status' });
      collection.index({ code: 1, created_at: -1 }, { name: 'security_incidents_code_timeline' });
      collection.index({ 'scope.subject.fingerprint': 1, status: 1 }, { sparse: true, name: 'security_incidents_subject_scope' });
      collection.index({ 'scope.network.ipFingerprint': 1, status: 1 }, { sparse: true, name: 'security_incidents_network_scope' });
      collection.index({ 'scope.device.fingerprint': 1, status: 1 }, { sparse: true, name: 'security_incidents_device_scope' });
      collection.index({ version: 1 }, { name: 'security_incidents_version' });
      collection.index({ created_at: -1 }, { name: 'security_incidents_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'security_incidents_expiry' });
    }, { failFast: true });
  }

  async down(context = {}) { await resolveSecuritySchema(context, this).drop('security_incidents'); }
}
