'use strict';

import { Schema } from '#rawmongo';

export default class CreateChatMembershipsCollection {
  async up() {
    await Schema.ensureCollection('chat_memberships');
    await Schema.table('chat_memberships', (collection) => {
      collection.index(
        { room_slug: 1, user_id: 1 },
        { unique: true, name: 'chat_memberships_room_user_unique' },
      );
      collection.index(
        { user_id: 1, updated_at: -1 },
        { name: 'chat_memberships_user_recent' },
      );
      collection.index(
        { room_slug: 1, left_at: 1 },
        { name: 'chat_memberships_active_room' },
      );
      collection.index(
        { room_slug: 1, last_read_at: -1 },
        { name: 'chat_memberships_read_state' },
      );
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('chat_memberships');
  }
}
