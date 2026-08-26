'use strict';
// app/Websocket/Services/ChatProtocolSerializer.js
function plain(value) {
  if (!value) return null;
  return typeof value.toJSON === 'function' ? value.toJSON() : { ...value };
}

function text(value) {
  return value == null ? null : String(value);
}

function iso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default class ChatProtocolSerializer {
  room(room, options = {}) {
    const data = plain(room) || {};
    return Object.freeze({
      id: text(data.id || data.slug),
      slug: text(data.slug),
      name: text(data.name),
      description: text(data.description || ''),
      status: text(data.status || 'active'),
      visibility: text(data.visibility || 'public'),
      createdBy: text(data.created_by),
      messageCount: Math.max(0, Number(data.message_count) || 0),
      memberCount: Math.max(0, Number(options.memberCount) || 0),
      unreadCount: Math.max(0, Number(options.unreadCount) || 0),
      lastActivityAt: iso(data.last_activity_at || data.updated_at || data.created_at),
      createdAt: iso(data.created_at),
      updatedAt: iso(data.updated_at),
    });
  }

  message(message) {
    const data = plain(message) || {};
    const deleted = Boolean(data.deleted_at);
    return Object.freeze({
      id: text(data.id || data._id),
      room: text(data.room_slug),
      sequence: Number.isSafeInteger(Number(data.sequence)) ? Number(data.sequence) : null,
      sender: Object.freeze({
        id: text(data.sender_id),
        displayName: text(data.sender_name || 'Unknown user'),
      }),
      text: deleted ? null : text(data.text || ''),
      deleted,
      edited: Boolean(data.edited_at),
      editedAt: iso(data.edited_at),
      deletedAt: iso(data.deleted_at),
      clientTempId: text(data.client_temp_id),
      createdAt: iso(data.created_at),
      updatedAt: iso(data.updated_at),
    });
  }


    user(user) {
    if (!user) {
      return null;
    }

    return Object.freeze({
      id:
        text(
          user.id,
        ),

      displayName:
        text(
          user.displayName ||
          user.name ||
          'Guest',
        ),

      username:
        user.username
          ? text(
              user.username,
            )
          : null,

      role:
        text(
          user.role ||
          (
            user.guest === true
              ? 'guest'
              : 'member'
          ),
        ),

      status:
        user.status
          ? text(
              user.status,
            )
          : null,

      guest:
        user.guest === true,

      avatarUrl:
        user.avatarUrl
          ? text(
              user.avatarUrl,
            )
          : null,
    });
  }

  presence(snapshot = []) {
    return Object.freeze(snapshot.map((entry) => Object.freeze({
      user: this.user(entry.user),
      socketCount: Math.max(1, Number(entry.socketCount) || 1),
      joinedAt: iso(entry.joinedAt),
      lastSeenAt: iso(entry.lastSeenAt),
    })));
  }

  history(result = {}) {
    return Object.freeze({
      room: text(result.room),
      messages: Object.freeze((result.messages || []).map((message) => this.message(message))),
      nextCursor: result.nextCursor || null,
      hasMore: result.hasMore === true,
    });
  }

  error(error, production = true) {
    if (typeof error?.safe === 'function') return error.safe(production);
    return Object.freeze({
      code: String(error?.code || 'CHAT_ERROR'),
      message: production && error?.expose !== true
        ? 'The chat operation could not be completed.'
        : String(error?.message || 'Chat operation failed.'),
      status: Number(error?.status) || 500,
      retryable: error?.retryable === true,
      details: error?.expose === true ? error?.details || null : null,
    });
  }
}
