'use strict';

import { Schema } from '#rawmongo';

export default class CreateChatMessagesCollection {
  async up() {
    await Schema.ensureCollection('chat_messages');
    await Schema.table('chat_messages', (collection) => {
      collection.index(
        { id: 1 },
        { unique: true, name: 'chat_messages_public_id_unique' },
      );
      collection.index(
        { room_slug: 1, created_at: -1, _id: -1 },
        { name: 'chat_messages_room_cursor' },
      );
      collection.index(
        { room_slug: 1, deleted_at: 1, created_at: -1, _id: -1 },
        { name: 'chat_messages_room_visible_cursor' },
      );
      collection.index(
        { sender_id: 1, created_at: -1 },
        { name: 'chat_messages_sender_timeline' },
      );
      collection.index(
        { room_slug: 1, sender_id: 1, idempotency_key: 1 },
        {
          unique: true,
          name: 'chat_messages_idempotency_unique',
          partialFilterExpression: {
            idempotency_key: { $type: 'string' },
          },
        },
      );
      collection.index(
        { client_temp_id: 1, sender_id: 1 },
        { name: 'chat_messages_client_temp_lookup', sparse: true },
      );
      collection.index(
        { updated_at: -1 },
        { name: 'chat_messages_updated' },
      );
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('chat_messages');
  }
}
