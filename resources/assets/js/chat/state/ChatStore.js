'use strict';

import { batch, computed, signal } from '#reactivity';

export class ChatStore {
  constructor(options = {}) {
    this.connection = signal('offline', { name: 'chat.connection' });
    this.currentUser = signal(options.currentUser || null, { name: 'chat.currentUser' });
    this.activeRoom = signal(options.activeRoom || null, { name: 'chat.activeRoom' });
    this.rooms = signal(Array.isArray(options.rooms) ? options.rooms.slice() : [], { name: 'chat.rooms' });
    this.messagesByRoom = signal(new Map(), { name: 'chat.messagesByRoom' });
    this.presenceByRoom = signal(new Map(), { name: 'chat.presenceByRoom' });
    this.typingByRoom = signal(new Map(), { name: 'chat.typingByRoom' });
    this.unreadCounts = signal(new Map(), { name: 'chat.unreadCounts' });
    this.pendingMessages = signal(new Map(), { name: 'chat.pendingMessages' });
    this.paginationCursors = signal(new Map(), { name: 'chat.paginationCursors' });
    this.historyLoading = signal(false, { name: 'chat.historyLoading' });
    this.errors = signal([], { name: 'chat.errors' });
    this.diagnostics = signal({
      profile: null,
      endpoint: null,
      path: null,
      namespace: '/chat',
      protocolVersion: null,
      protocolFingerprint: null,
      socketId: null,
      reconnectAttempt: 0,
      messagesSent: 0,
      messagesReceived: 0,
      acknowledgements: 0,
      lastRoundTripMs: null,
      routeHealth: null,
      lastSequenceGap: null,
    }, { name: 'chat.diagnostics' });

    this.activeRoomRecord = computed(() => {
      const slug = this.activeRoom();
      return this.rooms().find((room) => room.slug === slug) || null;
    });
    this.activeMessages = computed(() => this.messagesByRoom().get(this.activeRoom()) || []);
    this.activePresence = computed(() => this.presenceByRoom().get(this.activeRoom()) || []);
    this.activeTyping = computed(() => this.typingByRoom().get(this.activeRoom()) || []);
  }

  setConnection(state, details = {}) {
    batch(() => {
      this.connection.set(String(state));
      this.patchDiagnostics(details);
    });
  }

  setUser(user) {
    this.currentUser.set(user || null);
  }

  setRooms(rooms) {
    const list = dedupeBy(Array.isArray(rooms) ? rooms : [], 'slug')
      .sort((a, b) => String(b.lastActivityAt || '').localeCompare(String(a.lastActivityAt || '')));
    this.rooms.set(list);
    const unread = new Map(this.unreadCounts());
    for (const room of list) unread.set(room.slug, Number(room.unreadCount) || unread.get(room.slug) || 0);
    this.unreadCounts.set(unread);
  }

  upsertRoom(room) {
    const rooms = this.rooms().slice();
    const index = rooms.findIndex((entry) => entry.slug === room.slug);
    if (index === -1) rooms.unshift(room);
    else rooms[index] = { ...rooms[index], ...room };
    this.setRooms(rooms);
  }

  setActiveRoom(slug) {
    batch(() => {
      this.activeRoom.set(slug || null);
      if (slug) this.setUnread(slug, 0);
    });
  }

  replaceHistory(room, messages, options = {}) {
    const map = new Map(this.messagesByRoom());
    const existing = options.append ? (map.get(room) || []) : [];
    map.set(room, mergeMessages(existing, messages));
    this.messagesByRoom.set(map);
    const cursors = new Map(this.paginationCursors());
    cursors.set(room, { cursor: options.nextCursor || null, hasMore: options.hasMore === true });
    this.paginationCursors.set(cursors);
  }

  prependHistory(room, messages, options = {}) {
    const map = new Map(this.messagesByRoom());
    map.set(room, mergeMessages(messages, map.get(room) || []));
    this.messagesByRoom.set(map);
    const cursors = new Map(this.paginationCursors());
    cursors.set(room, { cursor: options.nextCursor || null, hasMore: options.hasMore === true });
    this.paginationCursors.set(cursors);
  }

  upsertMessage(message, options = {}) {
    if (!message?.room) return;
    const map = new Map(this.messagesByRoom());
    const list = (map.get(message.room) || []).slice();
    const index = list.findIndex((entry) => sameMessage(entry, message));
    if (index === -1) list.push(message);
    else list[index] = { ...list[index], ...message };
    list.sort(compareMessages);
    map.set(message.room, list);
    this.messagesByRoom.set(map);

    if (options.incoming && message.room !== this.activeRoom()) {
      this.setUnread(message.room, (this.unreadCounts().get(message.room) || 0) + 1);
    }
  }

  deleteMessage(message) {
    this.upsertMessage({ ...message, deleted: true, text: null });
  }

  setPresence(room, members) {
    const map = new Map(this.presenceByRoom());
    map.set(room, Array.isArray(members) ? members.slice() : []);
    this.presenceByRoom.set(map);
    const record = this.rooms().find((entry) => entry.slug === room);
    if (record) this.upsertRoom({ ...record, memberCount: map.get(room).length });
  }

  setTyping(room, users) {
    const map = new Map(this.typingByRoom());
    map.set(room, dedupeBy(Array.isArray(users) ? users : [], 'id'));
    this.typingByRoom.set(map);
  }

  updateTyping(room, user, typing) {
    const current = (this.typingByRoom().get(room) || []).slice();
    const filtered = current.filter((entry) => entry.id !== user?.id);
    if (typing && user?.id && user.id !== this.currentUser()?.id) filtered.push(user);
    this.setTyping(room, filtered);
  }

  setUnread(room, count) {
    const map = new Map(this.unreadCounts());
    map.set(room, Math.max(0, Number(count) || 0));
    this.unreadCounts.set(map);
  }

  addPending(record) {
    const map = new Map(this.pendingMessages());
    map.set(record.idempotencyKey, record);
    this.pendingMessages.set(map);
    this.upsertMessage(record.message);
  }

  patchPending(idempotencyKey, patch) {
    const map = new Map(this.pendingMessages());
    const current = map.get(idempotencyKey);
    if (!current) return null;
    const next = { ...current, ...patch };
    map.set(idempotencyKey, next);
    this.pendingMessages.set(map);
    if (next.message) this.upsertMessage(next.message);
    return next;
  }

  reconcilePending(idempotencyKey, message) {
    const map = new Map(this.pendingMessages());
    const pending = map.get(idempotencyKey);
    map.delete(idempotencyKey);
    this.pendingMessages.set(map);

    const messages = new Map(this.messagesByRoom());
    const room = message.room || pending?.message?.room;
    const list = (messages.get(room) || []).filter((entry) => !sameMessage(entry, pending?.message || {}));
    list.push({ ...message, delivery: 'acknowledged' });
    list.sort(compareMessages);
    messages.set(room, dedupeMessages(list));
    this.messagesByRoom.set(messages);
  }

  failPending(idempotencyKey, error) {
    const current = this.pendingMessages().get(idempotencyKey);
    if (!current) return;
    this.patchPending(idempotencyKey, {
      status: 'failed',
      error: { code: error?.code || null, message: error?.message || String(error) },
      message: { ...current.message, delivery: 'failed' },
    });
  }

  pushError(error) {
    const next = this.errors().slice(-19);
    next.push({
      code: error?.code || 'CHAT_ERROR',
      message: error?.message || String(error),
      at: Date.now(),
    });
    this.errors.set(next);
  }

  patchDiagnostics(patch = {}) {
    this.diagnostics.set({ ...this.diagnostics(), ...patch });
  }

  incrementDiagnostic(name, amount = 1) {
    const current = this.diagnostics();
    this.patchDiagnostics({ [name]: (Number(current[name]) || 0) + amount });
  }
}

function dedupeBy(values, key) {
  const map = new Map();
  for (const value of values) if (value?.[key] != null) map.set(value[key], value);
  return Array.from(map.values());
}

function sameMessage(left, right) {
  if (!left || !right) return false;
  return Boolean(
    (left.id && right.id && left.id === right.id) ||
    (left.clientTempId && right.clientTempId && left.clientTempId === right.clientTempId),
  );
}

function dedupeMessages(values) {
  const output = [];
  for (const value of values) {
    const index = output.findIndex((entry) => sameMessage(entry, value));
    if (index === -1) output.push(value);
    else output[index] = { ...output[index], ...value };
  }
  return output;
}

function mergeMessages(left, right) {
  return dedupeMessages([...(left || []), ...(right || [])]).sort(compareMessages);
}

function compareMessages(left, right) {
  const a = Date.parse(left?.createdAt || '') || Number(left?.clientCreatedAt) || 0;
  const b = Date.parse(right?.createdAt || '') || Number(right?.clientCreatedAt) || 0;
  if (a !== b) return a - b;
  return String(left?.id || left?.clientTempId || '').localeCompare(String(right?.id || right?.clientTempId || ''));
}

export default ChatStore;
