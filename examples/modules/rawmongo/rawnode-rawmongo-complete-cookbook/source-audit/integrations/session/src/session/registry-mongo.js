'use strict';

// src/session/registry-mongo.js
// Durable RawMongo session inventory for cross-node device/session administration.

import { resolveMongoSource } from './mongo-source.js';


export class MongoSessionRegistry {
  constructor(mongoOrOptions = {}, maybeOptions = {}) {
    const direct = resolveMongoSource(mongoOrOptions, maybeOptions);
    if (direct) {
      this.mongo = direct;
      this.options = maybeOptions;
    } else {
      this.options = mongoOrOptions || {};
      this.mongo = resolveMongoSource(
        this.options.mongo || this.options.client || globalThis.Mongo || null,
        this.options,
      );
    }
    if (!this.mongo) throw new TypeError('MongoSessionRegistry requires an injected RawMongo source exposing table() or collection().');
    this.collection = this.options.collection || 'session_registry';
    this.name = this.options.name || 'mongo-registry';
    this.ownsClient = this.options.owned === true;
    this._stats = { touches: 0, forgets: 0, reads: 0, createdAt: Date.now() };
  }
  table() { return this.mongo.table(this.collection); }
  async touch(sessionId, meta = {}) {
    const sid = String(sessionId || ''); if (!sid) return null;
    const now = new Date();
    const doc = await this.table().findOneAndUpdate({ _id: sid }, {
      $set: {
        user_id: meta.userId ?? meta.user_id ?? null,
        tenant_id: meta.tenantId ?? meta.tenant_id ?? null,
        expires_at: meta.expiresAt ? new Date(Number(meta.expiresAt)) : null,
        last_activity_at: now,
        meta,
      },
      $setOnInsert: { created_at: now },
    }, { upsert: true, returnDocument: 'after', returnOriginal: false });
    this._stats.touches++;
    return normalize(doc);
  }
  async meta(sessionId) { this._stats.reads++; return normalize(await this.table().find(String(sessionId))); }
  async forget(sessionId) { const table = this.table(); const result = typeof table.deleteOne === 'function' ? await table.deleteOne({ _id: String(sessionId) }) : await table.where('_id', String(sessionId)).delete(); this._stats.forgets++; return Number(result?.deletedCount ?? result) > 0; }
  async sessionsForUser(userId) { return this._ids('user_id', String(userId)); }
  async sessionsForTenant(tenantId) { return this._ids('tenant_id', String(tenantId)); }
  async _ids(field, id) {
    const query = this.table().where(field, id);
    const docs = await query.get?.() || [];
    return docs.filter((doc) => !doc.expires_at || new Date(doc.expires_at).getTime() > Date.now()).map((doc) => String(doc._id));
  }
  stats() { return { ...this._stats, collection: this.collection, ownsClient: this.ownsClient, uptimeMs: Date.now() - this._stats.createdAt }; }
  async health() { try { await this.table().limit?.(1).get?.(); return { ok: true, driver: this.name, stats: this.stats() }; } catch (error) { return { ok: false, driver: this.name, error: error?.message || String(error), stats: this.stats() }; } }
  async close() { if (this.ownsClient) await this.mongo?.close?.(); }
}
function normalize(doc) { return doc ? { sessionId: String(doc._id), userId: doc.user_id == null ? null : String(doc.user_id), tenantId: doc.tenant_id == null ? null : String(doc.tenant_id), expiresAt: doc.expires_at ? new Date(doc.expires_at).getTime() : null, createdAt: doc.created_at ? new Date(doc.created_at).getTime() : null, lastActivityAt: doc.last_activity_at ? new Date(doc.last_activity_at).getTime() : null, ...(doc.meta || {}) } : null; }
export default MongoSessionRegistry;
