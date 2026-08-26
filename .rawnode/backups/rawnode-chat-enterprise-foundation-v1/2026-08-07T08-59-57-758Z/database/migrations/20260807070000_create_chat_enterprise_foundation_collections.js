'use strict';

import { Schema } from '#rawmongo';

export default class CreateChatEnterpriseFoundationCollections {
  async up() {
    await Schema.ensureCollection('chat_outbox');
    await Schema.ensureCollection('chat_room_sequences');
    await Schema.ensureCollection('chat_audit_entries');

    await Schema.table('chat_outbox', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'chat_outbox_public_id_unique' });
      collection.index({ status: 1, available_at: 1, lock_expires_at: 1, created_at: 1 }, { name: 'chat_outbox_delivery_queue' });
      collection.index({ aggregate_type: 1, aggregate_id: 1, event: 1 }, { unique: true, name: 'chat_outbox_aggregate_event_unique' });
      collection.index({ room_slug: 1, sequence: 1 }, { name: 'chat_outbox_room_sequence' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'chat_outbox_expiry' });
    }, { failFast: true });

    await Schema.table('chat_room_sequences', (collection) => {
      collection.index({ room_slug: 1 }, { unique: true, name: 'chat_room_sequences_room_unique' });
      collection.index({ updated_at: -1 }, { name: 'chat_room_sequences_updated' });
    }, { failFast: true });

    await Schema.table('chat_audit_entries', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'chat_audit_public_id_unique' });
      collection.index({ actor_id: 1, created_at: -1 }, { name: 'chat_audit_actor_timeline', sparse: true });
      collection.index({ room_slug: 1, created_at: -1 }, { name: 'chat_audit_room_timeline', sparse: true });
      collection.index({ event: 1, outcome: 1, created_at: -1 }, { name: 'chat_audit_event_outcome' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'chat_audit_expiry' });
    }, { failFast: true });

    await Schema.table('chat_messages', (collection) => {
      collection.index({ room_slug: 1, sequence: 1 }, {
        unique: true,
        sparse: true,
        name: 'chat_messages_room_sequence_unique',
      });
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('chat_audit_entries');
    await Schema.drop('chat_room_sequences');
    await Schema.drop('chat_outbox');
  }
}
