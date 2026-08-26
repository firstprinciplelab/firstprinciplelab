'use strict';

import {
  batch,
  computed,
  signal,
} from '#reactivity';

export class ChatStore {
  constructor(options = {}) {
    this.connection = signal('offline', { name: 'chat.connection' });
    this.serverReady = signal(options.serverReady === true, { name: 'chat.serverReady' });
    this.storageReady = signal(options.storageReady === true, { name: 'chat.storageReady' });
    this.protocolReady = signal(false, { name: 'chat.protocolReady' });
    this.roomReady = signal(false, { name: 'chat.roomReady' });
    this.currentUser = signal(options.currentUser || null, { name: 'chat.currentUser' });
    this.preferredRoom = signal(options.preferredRoom || null, { name: 'chat.preferredRoom' });
    this.activeRoom = signal(options.activeRoom || null, { name: 'chat.activeRoom' });
    this.rooms = signal(Array.isArray(options.rooms) ? options.rooms.slice() : [], {
      name: 'chat.rooms',
    });
    this.messagesByRoom = signal(new Map(), { name: 'chat.messagesByRoom' });
    this.presenceByRoom = signal(new Map(), { name: 'chat.presenceByRoom' });
    this.typingByRoom = signal(new Map(), { name: 'chat.typingByRoom' });
    this.unreadCounts = signal(new Map(), { name: 'chat.unreadCounts' });
    this.pendingMessages = signal(new Map(), { name: 'chat.pendingMessages' });
    this.paginationCursors = signal(new Map(), { name: 'chat.paginationCursors' });
    this.historyLoading = signal(false, { name: 'chat.historyLoading' });
    this.historyLoadedRooms = signal(new Set(), { name: 'chat.historyLoadedRooms' });
    this.errors = signal([], { name: 'chat.errors' });
    this.diagnostics = signal({
      endpoint: null,
      path: null,
      namespace: '/chat',
      socketId: null,
      transportState: 'idle',
      protocolVersion: null,
      serverState: options.serverState || 'unknown',
      serverReady: options.serverReady === true,
      storageReady: options.storageReady === true,
      activeRoom: null,
      preferredRoom: options.preferredRoom || null,
      reconnectAttempt: 0,
      messagesSent: 0,
      messagesReceived: 0,
      acknowledgements: 0,
      lastRoundTripMs: null,
      closeCode: null,
      closeReason: null,
      lastErrorCode: options.serverError?.code || null,
      lastError: options.serverError?.message || null,
      routeHealth: null,
      recoveredOutbox: 0,
    }, { name: 'chat.diagnostics' });

    this.activeRoomRecord = computed(() => {
      const slug = this.activeRoom();
      return this.rooms().find((room) => room.slug === slug) || null;
    });
    this.activeMessages = computed(() => this.messagesByRoom().get(this.activeRoom()) || []);
    this.activePresence = computed(() => this.presenceByRoom().get(this.activeRoom()) || []);
    this.activeTyping = computed(() => this.typingByRoom().get(this.activeRoom()) || []);
    this.activeHistoryLoaded = computed(() => {
      const room = this.activeRoom();
      return Boolean(room && this.historyLoadedRooms().has(room));
    });
    this.canSend = computed(() => (
      this.connection() === 'online'
      && this.protocolReady()
      && this.roomReady()
      && Boolean(this.activeRoom())
      && this.serverReady()
      && this.storageReady()
    ));
  }

  setConnection(state, details = {}) {
    batch(() => {
      this.connection.set(String(state));
      this.patchDiagnostics(details);
    });
  }

  setServerHealth(health = {}) {
    batch(() => {
      if ('ready' in health) this.serverReady.set(health.ready === true);
      if ('storageReady' in health) this.storageReady.set(health.storageReady === true);
      this.patchDiagnostics({
        serverReady: this.serverReady(),
        storageReady: this.storageReady(),
        serverState: health.state || this.diagnostics().serverState,
        lastErrorCode: health.lastError?.code || null,
        lastError: health.lastError?.message || null,
      });
    });
  }

  setProtocolReady(ready, details = {}) {
    batch(() => {
      this.protocolReady.set(ready === true);
      this.patchDiagnostics({
        protocolVersion: details.protocolVersion || this.diagnostics().protocolVersion,
        ...details,
      });
    });
  }

  setRoomReady(ready, details = {}) {
    batch(() => {
      this.roomReady.set(ready === true);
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
    for (const room of list) {
      unread.set(room.slug, Number(room.unreadCount) || unread.get(room.slug) || 0);
    }
    this.unreadCounts.set(unread);
  }

  upsertRoom(room) {
    if (!room?.slug) return;
    const rooms = this.rooms().slice();
    const index = rooms.findIndex((entry) => entry.slug === room.slug);
    if (index === -1) rooms.unshift(room);
    else rooms[index] = { ...rooms[index], ...room };
    this.setRooms(rooms);
  }

  setPreferredRoom(slug) {
    this.preferredRoom.set(slug || null);
    this.patchDiagnostics({ preferredRoom: slug || null });
  }

  setActiveRoom(slug) {
    batch(() => {
      this.activeRoom.set(slug || null);
      this.patchDiagnostics({ activeRoom: slug || null });
      if (slug) this.setUnread(slug, 0);
    });
  }

  markHistoryLoaded(room, loaded = true) {
    if (!room) return;
    const values = new Set(this.historyLoadedRooms());
    if (loaded) values.add(room);
    else values.delete(room);
    this.historyLoadedRooms.set(values);
  }

  replaceHistory(room, messages, options = {}) {
    const map = new Map(this.messagesByRoom());
    const existing = options.append ? (map.get(room) || []) : [];
    map.set(room, mergeMessages(existing, messages));
    this.messagesByRoom.set(map);

    const cursors = new Map(this.paginationCursors());
    cursors.set(room, {
      cursor: options.nextCursor || null,
      hasMore: options.hasMore === true,
    });
    this.paginationCursors.set(cursors);
    this.markHistoryLoaded(room, true);
  }

  prependHistory(room, messages, options = {}) {
    const map = new Map(this.messagesByRoom());
    map.set(room, mergeMessages(messages, map.get(room) || []));
    this.messagesByRoom.set(map);

    const cursors = new Map(this.paginationCursors());
    cursors.set(room, {
      cursor: options.nextCursor || null,
      hasMore: options.hasMore === true,
    });
    this.paginationCursors.set(cursors);
    this.markHistoryLoaded(room, true);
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
    map.set(room, dedupeUsers(Array.isArray(users) ? users : []));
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
    if (!record?.idempotencyKey) return null;
    const map = new Map(this.pendingMessages());
    map.set(record.idempotencyKey, record);
    this.pendingMessages.set(map);
    if (record.message) this.upsertMessage(record.message);
    return record;
  }

  hydratePending(records = []) {
    for (const record of records) this.addPending(record);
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

  removePending(idempotencyKey) {
    const map = new Map(this.pendingMessages());
    const current = map.get(idempotencyKey) || null;
    map.delete(idempotencyKey);
    this.pendingMessages.set(map);
    return current;
  }

  reconcilePending(idempotencyKey, message) {
    const pending = this.removePending(idempotencyKey);
    const messages = new Map(this.messagesByRoom());
    const room = message.room || pending?.message?.room;
    const list = (messages.get(room) || [])
      .filter((entry) => !sameMessage(entry, pending?.message || {}));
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
      error: {
        code: error?.code || null,
        message: error?.message || String(error),
      },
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
  for (const value of values) {
    if (value?.[key] != null) map.set(value[key], value);
  }
  return Array.from(map.values());
}

function dedupeUsers(values) {
  const map = new Map();
  for (const value of values) {
    const id = value?.id || value?.user?.id;
    if (id != null) map.set(id, value?.user || value);
  }
  return Array.from(map.values());
}

function sameMessage(left, right) {
  if (!left || !right) return false;
  return Boolean(
    (left.id && right.id && left.id === right.id)
    || (
      left.clientTempId
      && right.clientTempId
      && left.clientTempId === right.clientTempId
    ),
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
  return String(left?.id || left?.clientTempId || '')
    .localeCompare(String(right?.id || right?.clientTempId || ''));
}

export default ChatStore;
