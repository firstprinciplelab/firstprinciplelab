'use strict';

import { Schema } from '#rawmongo';

/**
 * Additive Chat v2 lookup and reconciliation indexes.
 *
 * The migration does not rewrite application documents. Existing room,
 * message, and membership records remain compatible.
 */
export default class StabilizeChatV2Indexes {
  async up() {
    await Schema.ensureCollection('chat_rooms');
    await Schema.ensureCollection('chat_messages');
    await Schema.ensureCollection('chat_memberships');

    await Schema.table('chat_rooms', (collection) => {
      collection.index(
        { status: 1, slug: 1 },
        { name: 'chat_rooms_status_slug' },
      );
    }, { failFast: true });

    await Schema.table('chat_messages', (collection) => {
      collection.index(
        { room_slug: 1, id: 1 },
        { name: 'chat_messages_room_public_id' },
      );
      collection.index(
        { room_slug: 1, sender_id: 1, created_at: -1 },
        { name: 'chat_messages_room_sender_timeline' },
      );
    }, { failFast: true });

    await Schema.table('chat_memberships', (collection) => {
      collection.index(
        { user_id: 1, left_at: 1, updated_at: -1 },
        { name: 'chat_memberships_user_active_recent' },
      );
      collection.index(
        { room_slug: 1, user_id: 1, last_read_at: -1 },
        { name: 'chat_memberships_room_user_read' },
      );
    }, { failFast: true });
  }

  /**
   * Index removal is intentionally conservative: rolling back application
   * code does not require deleting compatible lookup indexes from production.
   */
  async down() {
    return true;
  }
}
