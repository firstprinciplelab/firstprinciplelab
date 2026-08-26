'use strict';

import { ensureSecurityCollection, resolveSecuritySchema } from './_resolve-security-schema.js';

export default class CreateSecurityPostureAndAttestations {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSecuritySchema(context, this);
    await ensureSecurityCollection(Schema, 'security_posture_snapshots');
    await ensureSecurityCollection(Schema, 'security_attestations');

    await Schema.table('security_posture_snapshots', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'security_posture_identity' });
      collection.index({ environment: 1, profile: 1, checked_at: -1 }, { name: 'security_posture_environment_profile' });
      collection.index({ status: 1, score: 1, checked_at: -1 }, { name: 'security_posture_status_score' });
      collection.index({ deployment_id: 1, checked_at: -1 }, { sparse: true, name: 'security_posture_deployment' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'security_posture_expiry' });
    }, { failFast: true });

    await Schema.table('security_attestations', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'security_attestations_identity' });
      collection.index({ issuer: 1, environment: 1, issued_at: -1 }, { name: 'security_attestations_issuer_environment' });
      collection.index({ deployment_id: 1 }, { sparse: true, name: 'security_attestations_deployment' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'security_attestations_expiry' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSecuritySchema(context, this);
    await Schema.drop('security_attestations');
    await Schema.drop('security_posture_snapshots');
  }
}
