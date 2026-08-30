'use strict';

import NotificationRepository from './NotificationRepository.js';
import { clone } from '../Support/canonical.js';

export class MemoryNotificationRepository extends NotificationRepository {
  constructor() {
    super();
    this.name = 'memory';
    this.notifications = new Map();
    this.notificationKeys = new Map();
    this.deliveries = new Map();
    this.preferences = new Map();
    this.workers = new Map();
    this.operationsAudit = new Map();
    this.lock = Promise.resolve();
  }

  async transaction(operation) {
    const predecessor = this.lock;
    let release;
    this.lock = new Promise((resolve) => { release = resolve; });
    await predecessor;
    const before = this.snapshotAll();
    try { return await operation(this); }
    catch (error) { this.restoreAll(before); throw error; }
    finally { release(); }
  }

  async createNotification(record) {
    const value = plain(record);
    const key = `${value.recipientAccountId}:${value.dedupeKey}`;
    const existingId = this.notificationKeys.get(key);
    if (existingId) return clone(this.notifications.get(existingId));
    this.notifications.set(value.id, clone(value));
    this.notificationKeys.set(key, value.id);
    return clone(value);
  }

  async listNotifications(query = {}) {
    const limit = Math.max(1, Math.min(500, Number(query.limit) || 50));
    return [...this.notifications.values()]
      .filter((entry) => {
        if (query.accountId && entry.recipientAccountId !== String(query.accountId)) return false;
        if (query.organizationId && entry.organizationId !== String(query.organizationId)) return false;
        if (query.status && entry.status !== String(query.status).toUpperCase()) return false;
        if (query.unreadOnly === true && entry.status !== 'UNREAD') return false;
        if (query.before && String(entry.createdAt) >= String(query.before)) return false;
        return true;
      })
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .slice(0, limit)
      .map(clone);
  }

  async countUnread(accountId, organizationId) {
    return [...this.notifications.values()].filter((entry) => (
      entry.recipientAccountId === String(accountId)
      && (!organizationId || entry.organizationId === String(organizationId))
      && entry.status === 'UNREAD'
    )).length;
  }

  async markRead(id, accountId, readAt) {
    const current = this.notifications.get(String(id));
    if (!current || current.recipientAccountId !== String(accountId)) return null;
    const next = { ...current, status: 'READ', readAt, updatedAt: readAt };
    this.notifications.set(next.id, next);
    return clone(next);
  }

  async markAllRead(accountId, organizationId, readAt) {
    let count = 0;
    for (const [id, current] of this.notifications) {
      if (current.recipientAccountId !== String(accountId) || current.status !== 'UNREAD') continue;
      if (organizationId && current.organizationId !== String(organizationId)) continue;
      this.notifications.set(id, { ...current, status: 'READ', readAt, updatedAt: readAt });
      count++;
    }
    return count;
  }

  async appendDelivery(record) {
    const value = plain(record);
    const key = value.dedupeKey || value.id;
    if (this.deliveries.has(key)) return clone(this.deliveries.get(key));
    this.deliveries.set(key, clone(value));
    return clone(value);
  }

  async getPreferences(accountId, organizationId) {
    return clone(this.preferences.get(`${organizationId}:${accountId}`) || null);
  }

  async savePreferences(record) {
    const value = plain(record);
    this.preferences.set(`${value.organizationId}:${value.accountId}`, clone(value));
    return clone(value);
  }

  async saveWorkerHeartbeat(record) {
    const value = plain(record);
    this.workers.set(String(value.owner), clone(value));
    return clone(value);
  }

  async listWorkerHeartbeats(query = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(query.limit) || 100));
    const now = Date.parse(String(query.now || new Date().toISOString()));
    for (const [owner, worker] of this.workers) {
      if (worker.expiresAt && Date.parse(worker.expiresAt) <= now) this.workers.delete(owner);
    }
    return [...this.workers.values()]
      .filter((entry) => !query.state || entry.state === query.state)
      .sort((left, right) => String(right.heartbeatAt || '').localeCompare(String(left.heartbeatAt || '')))
      .slice(0, limit)
      .map(clone);
  }

  async appendOperationsAudit(record) {
    const value = plain(record);
    if (this.operationsAudit.has(value.id)) return clone(this.operationsAudit.get(value.id));
    this.operationsAudit.set(value.id, clone(value));
    return clone(value);
  }

  async listOperationsAudit(query = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(query.limit) || 100));
    return [...this.operationsAudit.values()]
      .filter((entry) => !query.operation || entry.operation === query.operation)
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .slice(0, limit)
      .map(clone);
  }

  async purgeOperationsAudit(before, options = {}) {
    const cutoff = Date.parse(String(before || ''));
    const matches = [...this.operationsAudit.values()]
      .filter((entry) => Number.isFinite(cutoff) && Date.parse(entry.createdAt || 0) < cutoff)
      .slice(0, Math.max(1, Number(options.limit) || 10_000));
    if (options.dryRun !== true) for (const entry of matches) this.operationsAudit.delete(entry.id);
    return { matched: matches.length, deleted: options.dryRun === true ? 0 : matches.length, dryRun: options.dryRun === true };
  }

  async diagnostics() {
    return {
      driver: this.name,
      notifications: this.notifications.size,
      unread: [...this.notifications.values()].filter((entry) => entry.status === 'UNREAD').length,
      deliveries: this.deliveries.size,
      preferences: this.preferences.size,
      workers: this.workers.size,
      operationsAudit: this.operationsAudit.size,
    };
  }

  snapshotAll() {
    return {
      notifications: [...this.notifications.entries()].map(([key, value]) => [key, clone(value)]),
      notificationKeys: [...this.notificationKeys.entries()],
      deliveries: [...this.deliveries.entries()].map(([key, value]) => [key, clone(value)]),
      preferences: [...this.preferences.entries()].map(([key, value]) => [key, clone(value)]),
      workers: [...this.workers.entries()].map(([key, value]) => [key, clone(value)]),
      operationsAudit: [...this.operationsAudit.entries()].map(([key, value]) => [key, clone(value)]),
    };
  }

  restoreAll(snapshot) {
    this.notifications = new Map(snapshot.notifications);
    this.notificationKeys = new Map(snapshot.notificationKeys);
    this.deliveries = new Map(snapshot.deliveries);
    this.preferences = new Map(snapshot.preferences);
    this.workers = new Map(snapshot.workers || []);
    this.operationsAudit = new Map(snapshot.operationsAudit || []);
  }
}

function plain(value) { return clone(value?.toJSON?.() || value); }

export default MemoryNotificationRepository;
