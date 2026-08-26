'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneReceiptsCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_receipts', (collection) => {
      collection.index({ provider: 1, receipt_id: 1 }, { unique: true, name: 'phone_receipts_unique_event' });
      collection.index({ provider: 1, provider_message_id: 1, received_at: -1 }, { name: 'phone_receipts_provider_message' });
      collection.index({ message_id: 1, received_at: -1 }, { name: 'phone_receipts_message_timeline' });
      collection.index({ status: 1, received_at: -1 }, { name: 'phone_receipts_status' });
      collection.index({ tenant_id: 1, received_at: -1 }, { name: 'phone_receipts_tenant_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_receipts_expiry' });
    });
  }

  async down(context = {}) { await resolveSchema(context, this).drop('phone_receipts'); }
}
