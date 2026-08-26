'use strict';

import { Schema } from '../../src/index.js';

export default class UpgradePhoneDeliveryRecords {
  async up() {
    await Schema.ensureCollection('phone_messages');
    await Schema.ensureCollection('phone_receipts');
    await Schema.ensureCollection('phone_inbound');

    await Schema.table('phone_messages', (collection) => {
      collection.index(
        { tenant_id: 1, message_id: 1 },
        { unique: true, name: 'phone_messages_unique_tenant_message' },
      );
      collection.index(
        { provider: 1, provider_message_id: 1 },
        { name: 'phone_messages_provider_lookup', sparse: true },
      );
      collection.index(
        { tenant_id: 1, status: 1, updated_at: -1 },
        { name: 'phone_messages_status_timeline' },
      );
      collection.index(
        { tenant_id: 1, recipient_fingerprint: 1, created_at: -1 },
        { name: 'phone_messages_recipient_timeline' },
      );
      collection.index({ idempotency_key: 1 }, { unique: true, sparse: true, name: 'phone_messages_idempotency' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_messages_expiry' });
    }, { failFast: true });

    await Schema.table('phone_receipts', (collection) => {
      collection.index(
        { provider: 1, receipt_id: 1 },
        { unique: true, name: 'phone_receipts_unique_provider_receipt' },
      );
      collection.index(
        { provider: 1, provider_message_id: 1, received_at: -1 },
        { name: 'phone_receipts_provider_message' },
      );
      collection.index({ message_id: 1, received_at: -1 }, { name: 'phone_receipts_message_timeline' });
      collection.index({ status: 1, received_at: -1 }, { name: 'phone_receipts_status_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_receipts_expiry' });
    }, { failFast: true });

    await Schema.table('phone_inbound', (collection) => {
      collection.index(
        { provider: 1, event_id: 1 },
        { unique: true, name: 'phone_inbound_unique_provider_event' },
      );
      collection.index(
        { tenant_id: 1, from_fingerprint: 1, received_at: -1 },
        { name: 'phone_inbound_sender_timeline' },
      );
      collection.index({ tenant_id: 1, keyword: 1, received_at: -1 }, { name: 'phone_inbound_keyword_timeline' });
      collection.index({ provider_message_id: 1 }, { sparse: true, name: 'phone_inbound_provider_message' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'phone_inbound_expiry' });
    }, { failFast: true });
  }

  async down() {
    const indexes = {
      phone_messages: [
        'phone_messages_unique_tenant_message',
        'phone_messages_provider_lookup',
        'phone_messages_status_timeline',
        'phone_messages_recipient_timeline',
        'phone_messages_idempotency',
        'phone_messages_expiry',
      ],
      phone_receipts: [
        'phone_receipts_unique_provider_receipt',
        'phone_receipts_provider_message',
        'phone_receipts_message_timeline',
        'phone_receipts_status_timeline',
        'phone_receipts_expiry',
      ],
      phone_inbound: [
        'phone_inbound_unique_provider_event',
        'phone_inbound_sender_timeline',
        'phone_inbound_keyword_timeline',
        'phone_inbound_provider_message',
        'phone_inbound_expiry',
      ],
    };
    for (const [collection, names] of Object.entries(indexes)) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
