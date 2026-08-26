'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreatePhoneOutboxCollection {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.create('phone_outbox', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'phone_outbox_unique_id' });
      collection.index({ status: 1, availableAt: 1, createdAt: 1 }, { name: 'phone_outbox_pending' });
      collection.index({ status: 1, leaseUntil: 1 }, { name: 'phone_outbox_expired_leases' });
      collection.index({ tenant_id: 1, createdAt: -1 }, { name: 'phone_outbox_tenant_timeline' });
      collection.index({ 'message.idempotencyKey': 1 }, { sparse: true, name: 'phone_outbox_message_idempotency' });
      collection.index({ publishedAt: 1 }, { sparse: true, name: 'phone_outbox_published' });
    });
  }

  async down(context = {}) { await resolveSchema(context, this).drop('phone_outbox'); }
}
