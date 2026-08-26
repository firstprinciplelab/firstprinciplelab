'use strict';

import ChatMessage from '#models/ChatMessage.js';
import ChatRoomSequence from '#models/ChatRoomSequence.js';

export default class BackfillChatEnterpriseSequences {
  async up() {
    const rows = await ChatMessage.query().withTrashed().select(['room_slug']).get();
    const slugs = new Set();
    for (const row of rows) {
      const slug = row?.get?.('room_slug') || row?.room_slug;
      if (slug) slugs.add(String(slug));
    }

    for (const roomSlug of slugs) {
      const messages = await ChatMessage.query()
        .withTrashed()
        .where('room_slug', roomSlug)
        .orderBy('created_at', 'asc')
        .orderBy('_id', 'asc')
        .select(['_id', 'sequence'])
        .get();
      let sequence = 0;
      for (const message of messages) {
        const current = Number(message?.get?.('sequence') ?? message?.sequence);
        if (Number.isSafeInteger(current) && current > sequence) {
          sequence = current;
          continue;
        }
        sequence++;
        const id = message?.get?.('_id') || message?._id;
        await ChatMessage.updateOne({ _id: id }, { $set: { sequence } });
      }
      const now = new Date();
      await ChatRoomSequence.findOneAndUpdate(
        { room_slug: roomSlug },
        {
          $set: { sequence, updated_at: now },
          $setOnInsert: { room_slug: roomSlug, created_at: now, version: 0 },
        },
        { upsert: true, returnDocument: 'after' },
      );
    }
  }
  async down() { return true; }
}
