'use strict';
// app/Websocket/Repositories/ChatRepository.js
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { ObjectId, isDuplicateKeyError } from '#rawmongo';
import ChatRoom from '#models/ChatRoom.js';
import ChatMessage from '#models/ChatMessage.js';
import ChatMembership from '#models/ChatMembership.js';
import { chatError } from '../Support/ChatError.js';

export default class ChatRepository {
  constructor(options = {}) {
    this.Room = options.Room || ChatRoom;
    this.Message = options.Message || ChatMessage;
    this.Membership = options.Membership || ChatMembership;
    this.clock = options.clock || (() => new Date());
    this.consistency = options.consistency || null;
  }

  // async ensureGeneralRoom() {
  //   const now = this.clock();
  //   return await this.Room.query().firstOrCreateAtomic(
  //     { slug: 'general' },
  //     {
  //       id: 'general',
  //       name: 'General',
  //       description: 'The default public room.',
  //       status: 'active',
  //       visibility: 'public',
  //       created_by: 'system',
  //       last_activity_at: now,
  //       message_count: 0,
  //     },
  //   );
  // }

    async ensureGeneralRoom() {
    const now =
      this.clock();

    return await atomicUpsertModel(
      this.Room,
      {
        slug:
          'general',
      },
      {},
      {
        now,

        onInsert: {
          id:
            'general',

          name:
            'General',

          description:
            'The default public room.',

          status:
            'active',

          visibility:
            'public',

          created_by:
            'system',

          last_activity_at:
            now,

          message_count:
            0,
        },
      },
    );
  }

  setConsistency(consistency) {
    this.consistency = consistency || null;
    return this;
  }

  async listRooms(options = {}) {
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 50));
    const search = String(options.search || '').trim();
    const query = this.Room.query()
      .where('status', 'active')
      .orderBy('last_activity_at', 'desc')
      .limit(limit)
      .select([
        'id', 'slug', 'name', 'description', 'status', 'visibility',
        'created_by', 'message_count', 'last_activity_at', 'created_at', 'updated_at',
      ]);

    if (search) {
      const escaped = escapeRegExp(search.slice(0, 80));
      query.where({
        $or: [
          { name: { $regex: escaped, $options: 'i' } },
          { slug: { $regex: escaped, $options: 'i' } },
          { description: { $regex: escaped, $options: 'i' } },
        ],
      });
    }

    return await query.get();
  }

  async findRoom(slug, options = {}) {
    const query = this.Room.query().where('slug', slug);
    if (options.includeDisabled !== true) query.where('status', 'active');
    return await query.first();
  }

  async createRoom(attributes) {
    try {
      return await this.Room.create({
        id: attributes.slug,
        slug: attributes.slug,
        name: attributes.name,
        description: attributes.description || '',
        status: 'active',
        visibility: attributes.visibility || 'public',
        created_by: attributes.userId,
        last_activity_at: this.clock(),
        message_count: 0,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw chatError('A room with this name already exists.', 'CHAT_ROOM_EXISTS', {
          status: 409,
          expose: true,
        });
      }
      throw error;
    }
  }

  // async joinMembership(roomSlug, user) {
  //   const now = this.clock();
  //   return await this.Membership.query().updateOrCreateAtomic(
  //     { room_slug: roomSlug, user_id: user.id },
  //     {
  //       display_name: user.displayName,
  //       role: user.role || 'member',
  //       joined_at: now,
  //       left_at: null,
  //       muted: false,
  //     },
  //   );
  // }

    async joinMembership(
    roomSlug,
    user,
  ) {
    const now =
      this.clock();

    return await atomicUpsertModel(
      this.Membership,
      {
        room_slug:
          roomSlug,

        user_id:
          String(user.id),
      },
      {
        display_name:
          user.displayName,

        role:
          user.role ||
          'member',

        joined_at:
          now,

        left_at:
          null,
      },
      {
        now,

        /*
         * A user's mute preference must not be reset every time they rejoin.
         */
        onInsert: {
          muted:
            false,
        },
      },
    );
  }

  // async leaveMembership(roomSlug, userId) {
  //   const membership = await this.Membership.query()
  //     .where({ room_slug: roomSlug, user_id: userId })
  //     .first();
  //   if (!membership) return false;
  //   membership.set('left_at', this.clock());
  //   await membership.save({ validate: false });
  //   return true;
  // }


    async leaveMembership(
    roomSlug,
    userId,
  ) {
    const now =
      this.clock();

    const where = {
      room_slug:
        roomSlug,

      user_id:
        String(userId),
    };

    const versionKey =
      this.Membership.versionKey ||
      null;

    /*
     * Memberships created by the older updateOrCreateAtomic() implementation
     * may not contain the model version field. Initialize those records before
     * applying the versioned update.
     */
    if (versionKey) {
      await this.Membership.updateOne(
        {
          ...where,

          $or: [
            {
              [versionKey]: {
                $exists:
                  false,
              },
            },

            {
              [versionKey]:
                null,
            },
          ],
        },
        {
          $set: {
            [versionKey]:
              0,
          },
        },
      );
    }

    const updatedAt =
      this.Membership.updatedAt ||
      'updatedAt';

    const update = {
      $set: {
        left_at:
          now,

        [updatedAt]:
          now,
      },
    };

    if (versionKey) {
      update.$inc = {
        [versionKey]:
          1,
      };
    }

    const result =
      await this.Membership.updateOne(
        where,
        update,
      );

    return Number(
      result?.matchedCount ||
      0,
    ) > 0;
  }

  async membership(roomSlug, userId) {
    return await this.Membership.query()
      .where({ room_slug: roomSlug, user_id: userId })
      .first();
  }

  // async markRead(roomSlug, user, messageId = null) {
  //   const now = this.clock();
  //   return await this.Membership.query().updateOrCreateAtomic(
  //     { room_slug: roomSlug, user_id: user.id },
  //     {
  //       display_name: user.displayName,
  //       role: user.role || 'member',
  //       joined_at: now,
  //       left_at: null,
  //       last_read_message_id: messageId,
  //       last_read_at: now,
  //     },
  //   );
  // }

    async markRead(
    roomSlug,
    user,
    messageId = null,
  ) {
    if (messageId) {
      const marker = await this.Message.query().withTrashed().where({ id: messageId, room_slug: roomSlug }).first();
      if (!marker) throw chatError('The selected read marker does not belong to this room.', 'CHAT_MESSAGE_NOT_FOUND', { status: 404, expose: true });
    }
    const now =
      this.clock();

    return await atomicUpsertModel(
      this.Membership,
      {
        room_slug:
          roomSlug,

        user_id:
          String(user.id),
      },
      {
        display_name:
          user.displayName,

        role:
          user.role ||
          'member',

        left_at:
          null,

        last_read_message_id:
          messageId,

        last_read_at:
          now,
      },
      {
        now,

        /*
         * joined_at describes when the membership was established. Reading a
         * room must not reset it on every request.
         */
        onInsert: {
          joined_at:
            now,

          muted:
            false,
        },
      },
    );
  }

  async unreadCount(roomSlug, userId) {
    const membership = await this.membership(roomSlug, userId);
    const query = this.Message.query()
      .where('room_slug', roomSlug)
      .where('sender_id', '!=', userId);
    const lastReadAt = membership?.get?.('last_read_at') || membership?.last_read_at;
    if (lastReadAt) query.where('created_at', '>', lastReadAt);
    return await query.count();
  }

  async unreadCounts(rooms, userId) {
    const result = Object.create(null);
    await mapConcurrent(rooms, 8, async (room) => {
      const slug = room?.get?.('slug') || room?.slug;
      result[slug] = await this.unreadCount(slug, userId);
    });
    return result;
  }

  async createMessage(attributes) {
    const scope = {
      room_slug: attributes.roomSlug,
      sender_id: attributes.senderId,
      idempotency_key: attributes.idempotencyKey,
    };

    const existing = await this.Message.query().withTrashed().where(scope).first();
    if (existing) return { message: existing, duplicate: true };

    try {
      const message = await this.Message.create({
        id: randomUUID(),
        room_slug: attributes.roomSlug,
        sequence: Number.isSafeInteger(Number(attributes.sequence)) ? Number(attributes.sequence) : null,
        sender_id: attributes.senderId,
        sender_name: attributes.senderName,
        text: attributes.text,
        client_temp_id: attributes.clientTempId || null,
        idempotency_key: attributes.idempotencyKey,
        edited_at: null,
        deleted_at: null,
      });

      try {
        await this.Room.query().where('slug', attributes.roomSlug).update({
          last_activity_at: this.clock(),
        });
        await this.Room.query().where('slug', attributes.roomSlug).increment('message_count', 1);
      } catch (error) {
        this.consistency?.schedule?.(attributes.roomSlug, { reason: 'message-room-metadata', error });
      }

      return { message, duplicate: false };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const duplicate = await this.Message.query().withTrashed().where(scope).first();
      if (!duplicate) throw error;
      return { message: duplicate, duplicate: true };
    }
  }

  async reconcileRoom(roomSlug) {
    const latest = await this.Message.query().withTrashed().where('room_slug', roomSlug)
      .orderBy('created_at', 'desc').orderBy('_id', 'desc').select(['created_at']).first();
    const count = await this.Message.query().withTrashed().where('room_slug', roomSlug).count();
    const lastActivityAt = latest?.get?.('created_at') || latest?.created_at || this.clock();
    const result = await this.Room.updateOne(
      { slug: roomSlug },
      { $set: { message_count: Number(count) || 0, last_activity_at: lastActivityAt, updated_at: this.clock() } },
    );
    return Number(result?.matchedCount || 0) > 0;
  }

  async messageById(publicId, options = {}) {
    const query = this.Message.query().where('id', publicId);
    if (options.withTrashed === true) query.withTrashed();
    return await query.first();
  }

  async editMessage(publicId, senderId, text) {
    const message = await this.messageById(publicId, { withTrashed: true });
    if (!message) throw chatError('Message not found.', 'CHAT_MESSAGE_NOT_FOUND', { status: 404 });
    if (message.get('deleted_at')) throw chatError('Deleted messages cannot be edited.', 'CHAT_MESSAGE_DELETED', { status: 409 });
    if (String(message.get('sender_id')) !== String(senderId)) {
      throw chatError('You may edit only your own messages.', 'CHAT_MESSAGE_FORBIDDEN', { status: 403 });
    }
    message.set('text', text);
    message.set('edited_at', this.clock());
    await message.save({ validate: false });
    return message;
  }

  async deleteMessage(publicId, senderId) {
    const message = await this.messageById(publicId, { withTrashed: true });
    if (!message) throw chatError('Message not found.', 'CHAT_MESSAGE_NOT_FOUND', { status: 404 });
    if (message.get('deleted_at')) return message;
    if (String(message.get('sender_id')) !== String(senderId)) {
      throw chatError('You may delete only your own messages.', 'CHAT_MESSAGE_FORBIDDEN', { status: 403 });
    }
    await message.delete({ validate: false });
    return message;
  }

  async history(options = {}) {
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 50));
    const cursor = decodeCursor(options.cursor);
    const query = this.Message.query()
      .withTrashed()
      .where('room_slug', options.roomSlug)
      .orderBy('created_at', 'desc')
      .orderBy('_id', 'desc')
      .limit(limit + 1)
      .select([
        '_id', 'id', 'room_slug', 'sequence', 'sender_id', 'sender_name', 'text',
        'client_temp_id', 'edited_at', 'deleted_at', 'created_at', 'updated_at',
      ]);

    if (cursor) {
      query.where({
        $or: [
          { created_at: { $lt: cursor.createdAt } },
          {
            created_at: cursor.createdAt,
            _id: { $lt: cursor.id },
          },
        ],
      });
    }

    const rows = await query.get();
    const hasMore = rows.length > limit;
    const selected = hasMore ? rows.slice(0, limit) : rows;
    const oldest = selected[selected.length - 1];
    const oldestData = oldest?.toJSON?.() || oldest || null;

    return {
      room: options.roomSlug,
      messages: selected.reverse(),
      hasMore,
      nextCursor: hasMore && oldestData
        ? encodeCursor(oldestData.created_at, oldestData._id)
        : null,
    };
  }
}

/**
 * Perform a model-aware atomic upsert.
 *
 * RawMongo's current generic atomic helpers do not yet add model timestamps or
 * the optimistic-concurrency version field. This application-level helper
 * preserves those model contracts until the core helper is upgraded.
 */
async function atomicUpsertModel(
  ModelClass,
  where,
  values,
  options = {},
) {
  const now =
    options.now instanceof Date
      ? options.now
      : new Date();

  const set = {
    ...(values ||
      {}),
  };

  const setOnInsert = {
    ...(where ||
      {}),

    ...(options.onInsert ||
      {}),
  };

  if (
    ModelClass.timestamps ===
    true
  ) {
    const createdAt =
      ModelClass.createdAt ||
      'createdAt';

    const updatedAt =
      ModelClass.updatedAt ||
      'updatedAt';

    if (
      set[updatedAt] ===
      undefined
    ) {
      set[updatedAt] =
        now;
    }

    if (
      set[createdAt] ===
        undefined &&
      setOnInsert[createdAt] ===
        undefined
    ) {
      setOnInsert[createdAt] =
        now;
    }
  }

  const versionKey =
    ModelClass.versionKey ||
    null;

  if (
    versionKey &&
    set[versionKey] ===
      undefined &&
    setOnInsert[versionKey] ===
      undefined
  ) {
    setOnInsert[versionKey] =
      0;
  }

  /*
   * MongoDB does not permit the same path to be modified by both $set and
   * $setOnInsert.
   */
  for (
    const key
    of Object.keys(set)
  ) {
    delete setOnInsert[key];
  }

  const update = {
    $setOnInsert:
      setOnInsert,
  };

  if (
    Object.keys(set).length >
    0
  ) {
    update.$set =
      set;
  }

  const writeOptions = {
    upsert:
      true,

    returnDocument:
      'after',

    ...(options.writeOptions ||
      {}),
  };

  if (
    typeof ModelClass
      .findOneAndUpdateModel ===
    'function'
  ) {
    return await ModelClass
      .findOneAndUpdateModel(
        where,
        update,
        writeOptions,
      );
  }

  const document =
    await ModelClass
      .findOneAndUpdate(
        where,
        update,
        writeOptions,
      );

  if (!document) {
    return null;
  }

  return document instanceof
    ModelClass
      ? document
      : new ModelClass(
          document,
        );
}

function encodeCursor(createdAt, id) {
  if (!createdAt || !id) return null;
  return Buffer.from(JSON.stringify({
    createdAt: new Date(createdAt).toISOString(),
    id: String(id),
  }), 'utf8').toString('base64url');
}

function decodeCursor(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8'));
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime()) || !ObjectId.isValid(parsed.id)) throw new Error('invalid cursor');
    return { createdAt, id: new ObjectId(parsed.id) };
  } catch {
    throw chatError('History cursor is invalid.', 'CHAT_INVALID_PAYLOAD', { status: 422 });
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

async function mapConcurrent(values, concurrency, callback) {
  const list = Array.from(values || []);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, list.length) }, async () => {
    while (cursor < list.length) {
      const index = cursor++;
      await callback(list[index], index);
    }
  });
  await Promise.all(workers);
}
