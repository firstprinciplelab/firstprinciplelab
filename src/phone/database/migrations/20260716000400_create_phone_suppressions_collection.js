'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneSuppressionsCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_suppressions', (collection) => {
      collection.index({ tenant_id: 1, recipient_hash: 1 }, { unique: true, name: 'phone_suppressions_unique_scope' });
      collection.index({ reason: 1, created_at: -1 }, { name: 'phone_suppressions_reason' });
      collection.index({ source: 1, created_at: -1 }, { name: 'phone_suppressions_source' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_suppressions_expiry' });
    });
  }

  async down(context = {}) { await resolveSchema(context, this).drop('phone_suppressions'); }
}
