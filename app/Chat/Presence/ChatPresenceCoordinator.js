'use strict';

import { safeError, safeLog } from '../Support/safe.js';

export default class ChatPresenceCoordinator {
  constructor(options = {}) {
    this.local = options.local;
    this.distributed = options.distributed || null;
    this.namespace = options.namespace || '/chat';
    this.logger = options.logger || console;
    this.required = options.required === true;
    this.stats = { distributedJoins: 0, distributedLeaves: 0, distributedDisconnects: 0, distributedReads: 0, distributedFailures: 0 };
    this.lastError = null;
  }

  get distributedEnabled() { return Boolean(this.distributed); }

  async join(room, user, socketId, socket = null) {
    const local = this.local.join(room, user, socketId);
    if (!this.distributed) return local;
    try {
      const target = socket || { id: socketId, data: Object.create(null) };
      if (!target.data || typeof target.data !== 'object') target.data = Object.create(null);
      target.data.user = target.data.user || user;
      target.data.userId = target.data.userId || user?.id || null;
      target.data.presence = { user: publicUser(user) };
      await this.distributed.join(this.namespace, room, target);
      this.stats.distributedJoins++;
      return await this._mergeGlobal(room, local);
    } catch (error) {
      this._record(error, 'join', room);
      if (this.required) throw error;
      return local;
    }
  }

  async leave(room, userId, socketId, socket = null) {
    const local = this.local.leave(room, userId, socketId);
    if (!this.distributed) return local;
    try {
      await this.distributed.leave(this.namespace, room, socket || socketId, { reason: 'chat-leave' });
      this.stats.distributedLeaves++;
      return await this._mergeGlobal(room, local);
    } catch (error) {
      this._record(error, 'leave', room);
      if (this.required) throw error;
      return local;
    }
  }

  async disconnect(socketId, userId = null, socket = null) {
    const updates = this.local.disconnect(socketId, userId);
    if (!this.distributed) return updates;
    try {
      await this.distributed.removeSocket(this.namespace, socket || socketId, { reason: 'chat-disconnect' });
      this.stats.distributedDisconnects++;
      const merged = [];
      for (const update of updates) merged.push(await this._mergeGlobal(update.room, update));
      return merged;
    } catch (error) {
      this._record(error, 'disconnect', null);
      if (this.required) throw error;
      return updates;
    }
  }

  isMember(...args) { return this.local.isMember(...args); }
  startTyping(...args) { return this.local.startTyping(...args); }
  stopTyping(...args) { return this.local.stopTyping(...args); }
  snapshot(...args) { return this.local.snapshot(...args); }
  typingSnapshot(...args) { return this.local.typingSnapshot(...args); }
  memberCount(...args) { return this.local.memberCount(...args); }
  activeSocketCount() { return this.local.activeSocketCount(); }

  snapshotAll() {
    return Object.freeze({
      ...this.local.snapshotAll(),
      distributed: this.distributedEnabled,
      distributedStats: { ...this.stats },
      lastDistributedError: this.lastError,
    });
  }

  async globalSnapshot(room) {
    if (!this.distributed) {
      const members = this.local.snapshot(room);
      return { room, members, memberCount: members.length, socketCount: members.reduce((sum, entry) => sum + (entry.socketCount || 1), 0), distributed: false, at: Date.now() };
    }
    const snapshot = await this.distributed.snapshot(this.namespace, room, { withMeta: true });
    this.stats.distributedReads++;
    return normalizeDistributedSnapshot(snapshot, room);
  }

  async _mergeGlobal(room, localResult) {
    const global = await this.globalSnapshot(room);
    return { ...localResult, snapshot: global.members, memberCount: global.memberCount, distributed: true };
  }

  _record(error, operation, room) {
    this.stats.distributedFailures++;
    this.lastError = { ...safeError(error), operation, room };
    safeLog(this.logger, this.required ? 'error' : 'warn', '[ChatPresenceCoordinator] Distributed presence operation failed.', this.lastError);
  }

  close() { this.local.close?.(); }
}

function normalizeDistributedSnapshot(snapshot, room) {
  const users = new Map();
  for (const member of snapshot?.members || []) {
    const userId = member?.userId || member?.data?.user?.id || null;
    if (!userId) continue;
    const key = String(userId);
    const current = users.get(key) || { user: member?.data?.user || { id: key, displayName: 'Member', guest: false }, socketCount: 0, sockets: [] };
    current.socketCount++;
    if (member.socketId) current.sockets.push(member.socketId);
    users.set(key, current);
  }
  return { room: String(room), members: [...users.values()], memberCount: users.size, socketCount: Number(snapshot?.count || 0), distributed: true, at: snapshot?.at || Date.now() };
}
function publicUser(user) {
  return { id: user?.id || null, displayName: user?.displayName || 'Member', role: user?.role || (user?.guest ? 'guest' : 'member'), guest: user?.guest === true, avatarUrl: user?.avatarUrl || null };
}
