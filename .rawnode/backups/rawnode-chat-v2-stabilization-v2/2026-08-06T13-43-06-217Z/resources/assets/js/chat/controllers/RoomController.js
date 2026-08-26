'use strict';

export default class RoomController {
  constructor(app) {
    this.app = app;
  }

  created(request) {
    if (request.payload?.room) this.app.store.upsertRoom(request.payload.room);
  }

  joined(request) {
    const payload = request.payload || {};
    this.app.store.setPresence(payload.room, mergeUser(this.app.store.activePresence(), payload.user));
  }

  left(request) {
    const payload = request.payload || {};
    this.app.store.setPresence(payload.room, removeUser(this.app.store.presenceByRoom().get(payload.room), payload.user?.id));
  }

  disconnected(request) {
    this.left(request);
  }

  presence(request) {
    const payload = request.payload || {};
    this.app.store.setPresence(payload.room, payload.members || []);
  }

  read(request) {
    const payload = request.payload || {};
    if (payload.userId === this.app.store.currentUser()?.id) this.app.store.setUnread(payload.room, 0);
  }
}

function mergeUser(values = [], user) {
  if (!user?.id) return values || [];
  return [...(values || []).filter((entry) => entry.user?.id !== user.id), { user, socketCount: 1 }];
}

function removeUser(values = [], userId) {
  return (values || []).filter((entry) => entry.user?.id !== userId);
}
