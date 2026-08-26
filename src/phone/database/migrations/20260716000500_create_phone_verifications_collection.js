'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneVerificationsCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_verifications', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'phone_verifications_unique_id' });
      collection.index({ tenant_id: 1, recipient_hash: 1, purpose: 1, created_at: -1 }, { name: 'phone_verifications_scope' });
      collection.index({ consumed_at: 1 }, { sparse: true, name: 'phone_verifications_consumed' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'phone_verifications_expiry' });
      collection.index({ last_sent_at: 1 }, { name: 'phone_verifications_resend' });
    });
  }

  async down(context = {}) { await resolveSchema(context, this).drop('phone_verifications'); }
}
