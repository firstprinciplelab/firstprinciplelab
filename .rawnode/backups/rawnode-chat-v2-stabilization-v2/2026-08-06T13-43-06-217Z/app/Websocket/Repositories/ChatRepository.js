'use strict';

// app/Websocket/Repositories/ChatRepository.js

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import {
  ObjectId,
  isDuplicateKeyError,
} from '#rawmongo';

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
  }

  async ensureGeneralRoom() {
    const now = this.clock();
    return await this.Room.query().firstOrCreateAtomic(
      { slug: 'general' },
      {
        id: 'general',
        name: 'General',
        description: 'The default public room.',
        status: 'active',
        visibility: 'public',
        created_by: 'system',
        last_activity_at: now,
        message_count: 0,
      },
    );
  }

  async listRooms(options = {}) {
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 50));
    const search = String(options.search || '').trim();
    const query = this.Room.query()
      .where('status', 'active')
      .orderBy('last_activity_at', 'desc')
      .limit(limit)
      .select([
        'id',
        'slug',
        'name',
        'description',
        'status',
        'visibility',
        'created_by',
        'message_count',
        'last_activity_at',
        'created_at',
        'updated_at',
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

  async joinMembership(roomSlug, user) {
    const now = this.clock();
    const current = await this.membership(roomSlug, user.id);

    if (!current) {
      return await this.Membership.create({
        room_slug: roomSlug,
        user_id: user.id,
        display_name: user.displayName,
        role: user.role || 'member',
        joined_at: now,
        left_at: null,
        muted: false,
      });
    }

    current.set('display_name', user.displayName);
    current.set('role', user.role || current.get('role') || 'member');

    // A second tab must not reset the original active-session join time.
    if (current.get('left_at')) current.set('joined_at', now);
    current.set('left_at', null);
    await current.save({ validate: false });
    return current;
  }

  async leaveMembership(roomSlug, userId) {
    const membership = await this.membership(roomSlug, userId);
    if (!membership || membership.get('left_at')) return false;
    membership.set('left_at', this.clock());
    await membership.save({ validate: false });
    return true;
  }

  async membership(roomSlug, userId) {
    return await this.Membership.query()
      .where({ room_slug: roomSlug, user_id: userId })
      .first();
  }

  async markRead(roomSlug, user, messageId = null) {
    const now = this.clock();
    const membership = await this.membership(roomSlug, user.id);

    if (!membership) {
      return await this.Membership.create({
        room_slug: roomSlug,
        user_id: user.id,
        display_name: user.displayName,
        role: user.role || 'member',
        joined_at: now,
        left_at: null,
        last_read_message_id: messageId,
        last_read_at: now,
        muted: false,
      });
    }

    membership.set('display_name', user.displayName);
    membership.set('role', user.role || membership.get('role') || 'member');
    membership.set('left_at', null);
    membership.set('last_read_message_id', messageId);
    membership.set('last_read_at', now);
    await membership.save({ validate: false });
    return membership;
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

  /**
   * Persist one message exactly once. Room counters are derived metadata; a
   * failure updating them after the insert is reported for bounded repair and
   * must never cause the acknowledged message insert to be repeated.
   */
  async createMessage(attributes) {
    const scope = {
      room_slug: attributes.roomSlug,
      sender_id: attributes.senderId,
      idempotency_key: attributes.idempotencyKey,
    };

    const existing = await this.Message.query().withTrashed().where(scope).first();
    if (existing) {
      return {
        message: existing,
        duplicate: true,
        metadataRepairRequired: false,
        metadataError: null,
      };
    }

    let message;
    try {
      message = await this.Message.create({
        id: randomUUID(),
        room_slug: attributes.roomSlug,
        sender_id: attributes.senderId,
        sender_name: attributes.senderName,
        text: attributes.text,
        client_temp_id: attributes.clientTempId || null,
        idempotency_key: attributes.idempotencyKey,
        edited_at: null,
        deleted_at: null,
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const duplicate = await this.Message.query().withTrashed().where(scope).first();
      if (!duplicate) throw error;
      return {
        message: duplicate,
        duplicate: true,
        metadataRepairRequired: false,
        metadataError: null,
      };
    }

    let metadataError = null;
    try {
      const now = this.clock();
      await this.Room.query()
        .where('slug', attributes.roomSlug)
        .write()
        .set('last_activity_at', now)
        .set('updated_at', now)
        .increment('message_count', 1)
        .expectAtLeast(1)
        .execute();
    } catch (error) {
      metadataError = error;
    }

    return {
      message,
      duplicate: false,
      metadataRepairRequired: Boolean(metadataError),
      metadataError,
    };
  }

  async reconcileRoom(roomSlug) {
    const count = await this.Message.query()
      .withTrashed()
      .where('room_slug', roomSlug)
      .count();

    const latest = await this.Message.query()
      .withTrashed()
      .where('room_slug', roomSlug)
      .orderBy('created_at', 'desc')
      .orderBy('_id', 'desc')
      .select(['created_at'])
      .first();

    const room = await this.findRoom(roomSlug, { includeDisabled: true });
    if (!room) {
      throw chatError('Chat room not found during metadata repair.', 'CHAT_ROOM_NOT_FOUND', {
        status: 404,
        expose: false,
      });
    }

    room.set('message_count', Math.max(0, Number(count) || 0));
    if (latest?.get?.('created_at')) room.set('last_activity_at', latest.get('created_at'));
    await room.save({ validate: false });
    return room;
  }

  async messageById(publicId, options = {}) {
    const query = this.Message.query().where('id', publicId);
    if (options.withTrashed === true) query.withTrashed();
    return await query.first();
  }

  async messageInRoom(publicId, roomSlug, options = {}) {
    const query = this.Message.query().where({ id: publicId, room_slug: roomSlug });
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
        '_id',
        'id',
        'room_slug',
        'sender_id',
        'sender_name',
        'text',
        'client_temp_id',
        'edited_at',
        'deleted_at',
        'created_at',
        'updated_at',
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
    if (Number.isNaN(createdAt.getTime()) || !ObjectId.isValid(parsed.id)) {
      throw new Error('invalid cursor');
    }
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
