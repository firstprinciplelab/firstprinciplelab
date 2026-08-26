'use strict';

import { Schema } from '#rawmongo';

const collectionName = process.env.LIVE_CHAT_COLLECTION || 'live_chat_messages';

export default class CreateLiveChatMessagesCollection {
  async up() {
    await Schema.create(collectionName, (collection) => {
      collection.index({ id: 1 }, {
        unique: true,
        name: 'live_chat_messages_id_unique',
      });

      collection.index({ room: 1, created_at: -1 }, {
        name: 'live_chat_messages_room_timeline',
      });

      collection.index({ room: 1, sender_client_id: 1, created_at: -1 }, {
        name: 'live_chat_messages_sender_timeline',
      });

      collection.index({ expires_at: 1 }, {
        expireAfterSeconds: 0,
        sparse: true,
        name: 'live_chat_messages_expiry',
      });
    });
  }

  async down() {
    await Schema.drop(collectionName);
  }
}
