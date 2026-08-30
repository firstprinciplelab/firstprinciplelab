'use strict';

import NotificationRepository from './NotificationRepository.js';
import { clone } from '../Support/canonical.js';
import { NotificationConfigurationError, NotificationPersistenceError } from '../Errors/NotificationErrors.js';

export class RawMongoNotificationRepository extends NotificationRepository {
  constructor(database, options = {}) {
    super();
    if (!database) throw new NotificationConfigurationError('RawMongo notification persistence requires a database binding.');
    this.name = 'rawmongo';
    this.database = database;
    this.collections = Object.freeze({
      notifications: 'fpl_notifications',
      deliveries: 'fpl_notification_deliveries',
      preferences: 'fpl_notification_preferences',
      ...(options.collections || {}),
    });
    this.session = options.session || null;
    this.requireTransactions = options.requireTransactions !== false;
  }

  async transaction(operation) {
    if (this.session) return operation(this);
    if (typeof this.database.withTransaction === 'function') {
      return this.database.withTransaction(async (session) => operation(this.bound(session)));
    }
    if (typeof this.database.startSession === 'function') {
      const session = await this.database.startSession();
      try {
        if (typeof session.withTransaction === 'function') {
          let result;
          await session.withTransaction(async () => { result = await operation(this.bound(session)); });
          return result;
        }
        if (this.requireTransactions) throw new NotificationPersistenceError('RawMongo notification transactions are unavailable.');
        return operation(this.bound(session));
      } finally { await session.endSession?.(); }
    }
    if (this.requireTransactions) throw new NotificationPersistenceError('RawMongo notification transactions are required.');
    return operation(this);
  }

  async createNotification(record) {
    const value = plain(record);
    const filter = { recipientAccountId: value.recipientAccountId, dedupeKey: value.dedupeKey };
    const result = await this.c('notifications').findOneAndUpdate(
      filter,
      { $setOnInsert: value },
      { ...this.options(), upsert: true, returnDocument: 'after' },
    );
    const document = result?.value || result || await this.c('notifications').findOne(filter, this.options());
    return clean(document);
  }

  async listNotifications(query = {}) {
    const filter = compact({
      recipientAccountId: query.accountId,
      organizationId: query.organizationId,
      status: query.status ? String(query.status).toUpperCase() : undefined,
    });
    if (query.unreadOnly === true) filter.status = 'UNREAD';
    if (query.before) filter.createdAt = { $lt: String(query.before) };
    const cursor = this.c('notifications').find(filter, this.options()).sort({ createdAt: -1 });
    const limited = typeof cursor.limit === 'function' ? cursor.limit(Math.max(1, Math.min(500, Number(query.limit) || 50))) : cursor;
    return (await limited.toArray()).map(clean);
  }

  async countUnread(accountId, organizationId) {
    return this.c('notifications').countDocuments(compact({
      recipientAccountId: String(accountId),
      organizationId: organizationId ? String(organizationId) : undefined,
      status: 'UNREAD',
    }), this.options());
  }

  async markRead(id, accountId, readAt) {
    const result = await this.c('notifications').findOneAndUpdate(
      { id: String(id), recipientAccountId: String(accountId) },
      { $set: { status: 'READ', readAt, updatedAt: readAt } },
      { ...this.options(), returnDocument: 'after' },
    );
    return clean(result?.value || result);
  }

  async markAllRead(accountId, organizationId, readAt) {
    const result = await this.c('notifications').updateMany(
      compact({ recipientAccountId: String(accountId), organizationId, status: 'UNREAD' }),
      { $set: { status: 'READ', readAt, updatedAt: readAt } },
      this.options(),
    );
    return Number(result?.modifiedCount ?? result?.nModified ?? 0);
  }

  async appendDelivery(record) {
    const value = plain(record);
    const filter = { dedupeKey: value.dedupeKey };
    const result = await this.c('deliveries').findOneAndUpdate(
      filter,
      { $setOnInsert: value },
      { ...this.options(), upsert: true, returnDocument: 'after' },
    );
    return clean(result?.value || result || await this.c('deliveries').findOne(filter, this.options()));
  }

  async getPreferences(accountId, organizationId) {
    return clean(await this.c('preferences').findOne({ accountId: String(accountId), organizationId: String(organizationId) }, this.options()));
  }

  async savePreferences(record) {
    const value = plain(record);
    const filter = { accountId: value.accountId, organizationId: value.organizationId };
    const result = await this.c('preferences').findOneAndUpdate(
      filter,
      { $set: value },
      { ...this.options(), upsert: true, returnDocument: 'after' },
    );
    return clean(result?.value || result || await this.c('preferences').findOne(filter, this.options()));
  }

  async diagnostics() {
    const [notifications, unread, deliveries, preferences] = await Promise.all([
      this.c('notifications').countDocuments({}, this.options()),
      this.c('notifications').countDocuments({ status: 'UNREAD' }, this.options()),
      this.c('deliveries').countDocuments({}, this.options()),
      this.c('preferences').countDocuments({}, this.options()),
    ]);
    return { driver: this.name, notifications, unread, deliveries, preferences };
  }

  c(key) {
    const name = this.collections[key];
    const database = this.database?.db || this.database;
    const value = database?.collection?.(name) || this.database?.getCollection?.(name) || this.database?.table?.(name);
    if (!value) throw new NotificationPersistenceError(`Notification collection '${name}' is unavailable.`);
    return value;
  }

  options(extra = {}) { return this.session ? { ...extra, session: this.session } : extra; }
  bound(session) {
    return new RawMongoNotificationRepository(this.database, {
      collections: this.collections,
      session,
      requireTransactions: this.requireTransactions,
    });
  }
}

function plain(value) { return clone(value?.toJSON?.() || value); }
function clean(value) { if (!value) return null; const result = clone(value); delete result._id; return result; }
function compact(value) { return Object.fromEntries(Object.entries(value || {}).filter(([, item]) => item !== undefined && item !== null)); }

export default RawMongoNotificationRepository;
