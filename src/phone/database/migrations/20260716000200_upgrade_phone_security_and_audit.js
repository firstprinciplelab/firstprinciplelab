'use strict';

import { Schema } from '../../src/index.js';

export default class UpgradePhoneSecurityAndAudit {
  async up() {
    await Schema.ensureCollection('phone_suppressions');
    await Schema.ensureCollection('phone_verifications');
    await Schema.ensureCollection('phone_audit');

    await Schema.table('phone_suppressions', (collection) => {
      collection.index(
        { tenant_id: 1, recipient_fingerprint: 1 },
        { unique: true, name: 'phone_suppressions_unique_scope' },
      );
      collection.index({ reason: 1, created_at: -1 }, { name: 'phone_suppressions_reason_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_suppressions_expiry' });
    }, { failFast: true });

    await Schema.table('phone_verifications', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'phone_verifications_unique_id' });
      collection.index(
        { tenant_id: 1, recipient_fingerprint: 1, purpose: 1, created_at: -1 },
        { name: 'phone_verifications_recipient_purpose' },
      );
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'phone_verifications_expiry' });
      collection.index({ consumed_at: 1 }, { sparse: true, name: 'phone_verifications_consumed' });
    }, { failFast: true });

    await Schema.table('phone_audit', (collection) => {
      collection.index({ event: 1, created_at: -1 }, { name: 'phone_audit_event_timeline' });
      collection.index({ tenant_id: 1, created_at: -1 }, { name: 'phone_audit_tenant_timeline' });
      collection.index({ message_id: 1, created_at: -1 }, { name: 'phone_audit_message_timeline' });
      collection.index({ provider: 1, created_at: -1 }, { name: 'phone_audit_provider_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_audit_expiry' });
    }, { failFast: true });
  }

  async down() {
    for (const [collection, names] of Object.entries({
      phone_suppressions: [
        'phone_suppressions_unique_scope',
        'phone_suppressions_reason_timeline',
        'phone_suppressions_expiry',
      ],
      phone_verifications: [
        'phone_verifications_unique_id',
        'phone_verifications_recipient_purpose',
        'phone_verifications_expiry',
        'phone_verifications_consumed',
      ],
      phone_audit: [
        'phone_audit_event_timeline',
        'phone_audit_tenant_timeline',
        'phone_audit_message_timeline',
        'phone_audit_provider_timeline',
        'phone_audit_expiry',
      ],
    })) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
