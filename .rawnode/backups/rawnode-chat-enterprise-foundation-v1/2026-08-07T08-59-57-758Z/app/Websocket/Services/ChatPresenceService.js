'use strict';

// app/Websocket/Services/ChatPresenceService.js
import { chatError } from '../Support/ChatError.js';

export default class ChatPresenceService {
  constructor(options = {}) {
    this.maximumRooms = Math.max(1, Number(options.maximumRooms) || 1_000);
    this.maximumUsersPerRoom = Math.max(1, Number(options.maximumUsersPerRoom) || 10_000);
    this.maximumSockets = Math.max(1, Number(options.maximumSockets) || 100_000);
    this.typingTimeoutMs = Math.max(500, Number(options.typingTimeoutMs) || 4_000);
    this.rooms = new Map();
    this.socketRooms = new Map();
    this.typing = new Map();
    this.closed = false;
  }

  join(room, user, socketId) {
    this._assertOpen();
    if (!this.socketRooms.has(socketId) && this.socketRooms.size >= this.maximumSockets) {
      throw chatError('Chat presence capacity is temporarily exhausted.', 'CHAT_RATE_LIMITED', {
        status: 503,
        retryable: true,
      });
    }

    let members = this.rooms.get(room);
    if (!members) {
      if (this.rooms.size >= this.maximumRooms) {
        throw chatError('Chat room presence capacity is exhausted.', 'CHAT_RATE_LIMITED', {
          status: 503,
          retryable: true,
        });
      }
      members = new Map();
      this.rooms.set(room, members);
    }

    let member = members.get(user.id);
    const firstPresence = !member;
    if (!member) {
      if (members.size >= this.maximumUsersPerRoom) {
        throw chatError('This room has reached its presence limit.', 'CHAT_RATE_LIMITED', {
          status: 503,
          retryable: true,
        });
      }
      member = {
        user: { ...user },
        sockets: new Set(),
        joinedAt: new Date(),
        lastSeenAt: new Date(),
      };
      members.set(user.id, member);
    }

    member.user = { ...user };
    member.lastSeenAt = new Date();
    member.sockets.add(socketId);

    let rooms = this.socketRooms.get(socketId);
    if (!rooms) {
      rooms = new Set();
      this.socketRooms.set(socketId, rooms);
    }
    rooms.add(room);

    return {
      firstPresence,
      memberCount: members.size,
      snapshot: this.snapshot(room),
    };
  }

  leave(room, userId, socketId) {
    const members = this.rooms.get(room);
    if (!members) return { lastPresence: false, memberCount: 0, snapshot: [] };

    const member = members.get(userId);
    if (!member) return { lastPresence: false, memberCount: members.size, snapshot: this.snapshot(room) };

    member.sockets.delete(socketId);
    member.lastSeenAt = new Date();
    this.stopTyping(room, userId);

    const lastPresence = member.sockets.size === 0;
    if (lastPresence) members.delete(userId);
    if (members.size === 0) this.rooms.delete(room);

    const rooms = this.socketRooms.get(socketId);
    rooms?.delete(room);
    if (rooms?.size === 0) this.socketRooms.delete(socketId);

    return {
      lastPresence,
      memberCount: members.size,
      snapshot: this.snapshot(room),
    };
  }

  disconnect(socketId, userId = null) {
    const rooms = Array.from(this.socketRooms.get(socketId) || []);
    const updates = [];
    for (const room of rooms) {
      const members = this.rooms.get(room);
      const resolvedUserId = userId || findUserBySocket(members, socketId);
      if (!resolvedUserId) continue;
      updates.push({ room, userId: resolvedUserId, ...this.leave(room, resolvedUserId, socketId) });
    }
    this.socketRooms.delete(socketId);
    return updates;
  }

  isMember(room, userId, socketId = null) {
    const member = this.rooms.get(room)?.get(userId);
    if (!member) return false;
    return socketId ? member.sockets.has(socketId) : member.sockets.size > 0;
  }

  startTyping(room, user, socketId, onExpire = null) {
    if (!this.isMember(room, user.id, socketId)) {
      throw chatError('Join the room before sending typing updates.', 'CHAT_ROOM_FORBIDDEN', { status: 403 });
    }

    const key = `${room}:${user.id}`;
    this.stopTyping(room, user.id);
    const entry = {
      room,
      user: { ...user },
      socketId,
      startedAt: Date.now(),
      timer: null,
    };
    entry.timer = setTimeout(() => {
      this.typing.delete(key);
      try { onExpire?.(entry); } catch {}
    }, this.typingTimeoutMs);
    entry.timer.unref?.();
    this.typing.set(key, entry);
    return this.typingSnapshot(room);
  }

  stopTyping(room, userId) {
    const key = `${room}:${userId}`;
    const entry = this.typing.get(key);
    if (!entry) return false;
    if (entry.timer) clearTimeout(entry.timer);
    this.typing.delete(key);
    return true;
  }

  snapshot(room) {
    const members = this.rooms.get(room);
    if (!members) return [];
    return Array.from(members.values(), (member) => ({
      user: { ...member.user },
      socketCount: member.sockets.size,
      joinedAt: member.joinedAt,
      lastSeenAt: member.lastSeenAt,
    }));
  }

  typingSnapshot(room) {
    const output = [];
    for (const entry of this.typing.values()) {
      if (entry.room === room) output.push({ user: { ...entry.user }, startedAt: entry.startedAt });
    }
    return output;
  }

  memberCount(room) {
    return this.rooms.get(room)?.size || 0;
  }

  activeSocketCount() {
    return this.socketRooms.size;
  }

  snapshotAll() {
    return {
      rooms: this.rooms.size,
      activeSockets: this.socketRooms.size,
      typingUsers: this.typing.size,
      members: Object.fromEntries(Array.from(this.rooms, ([room, members]) => [room, members.size])),
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.typing.values()) if (entry.timer) clearTimeout(entry.timer);
    this.typing.clear();
    this.rooms.clear();
    this.socketRooms.clear();
  }

  _assertOpen() {
    if (this.closed) throw chatError('Chat presence service is closed.', 'CHAT_STORAGE_UNAVAILABLE', { status: 503 });
  }
}

function findUserBySocket(members, socketId) {
  if (!members) return null;
  for (const [userId, member] of members) if (member.sockets.has(socketId)) return userId;
  return null;
}
