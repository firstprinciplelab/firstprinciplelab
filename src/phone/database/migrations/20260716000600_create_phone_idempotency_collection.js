'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneIdempotencyCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_idempotency', (collection) => {
      collection.index({ state: 1, expires_at: 1 }, { name: 'phone_idempotency_state_expiry' });
      collection.index({ owner: 1, state: 1, expires_at: 1 }, { sparse: true, name: 'phone_idempotency_owner_lease' });
      collection.index({ updated_at: -1 }, { name: 'phone_idempotency_updated' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'phone_idempotency_expiry' });
    });
  }

  async down(context = {}) {
    await resolveSchema(context, this).drop('phone_idempotency');
  }
}
