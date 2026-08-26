'use strict';

import { Schema } from '#rawmongo';

export default class CreateChatRoomsCollection {
  async up() {
    await Schema.ensureCollection('chat_rooms');
    await Schema.table('chat_rooms', (collection) => {
      collection.index(
        { slug: 1 },
        { unique: true, name: 'chat_rooms_slug_unique' },
      );
      collection.index(
        { status: 1, last_activity_at: -1 },
        { name: 'chat_rooms_status_activity' },
      );
      collection.index(
        { visibility: 1, status: 1, last_activity_at: -1 },
        { name: 'chat_rooms_visibility_activity' },
      );
      collection.index(
        { created_by: 1, created_at: -1 },
        { name: 'chat_rooms_creator_timeline' },
      );
      collection.index(
        { updated_at: -1 },
        { name: 'chat_rooms_updated' },
      );
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('chat_rooms');
  }
}
