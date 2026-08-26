'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneMessagesCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_messages', (collection) => {
      collection.index({ tenant_id: 1, id: 1 }, { unique: true, name: 'phone_messages_unique_scope' });
      collection.index({ tenant_id: 1, idempotency_key: 1 }, { unique: true, sparse: true, name: 'phone_messages_idempotency_scope' });
      collection.index({ provider: 1, provider_message_id: 1 }, { sparse: true, name: 'phone_messages_provider_lookup' });
      collection.index({ status: 1, updated_at: -1 }, { name: 'phone_messages_status_updated' });
      collection.index({ tenant_id: 1, recipient_hash: 1, created_at: -1 }, { name: 'phone_messages_recipient_timeline' });
      collection.index({ scheduled_at: 1, status: 1 }, { sparse: true, name: 'phone_messages_schedule' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_messages_expiry' });
    });
  }

  async down(context = {}) { await resolveSchema(context, this).drop('phone_messages'); }
}
