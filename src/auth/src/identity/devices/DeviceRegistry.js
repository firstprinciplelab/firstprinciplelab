'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { futureDate, randomId } from '../../support.js';
import { deepFreeze } from '../support.js';

export class DeviceRegistry {
  constructor(options = {}) {
    this.dbResolver = typeof options.db === 'function' ? options.db : () => options.db || null;
    this.collection = options.collection || 'auth_devices';
    this.maxPerUser = Number(options.maxPerUser || 100);
    this.trustTtl = options.trustTtl || '30d';
    this.memory = new Map();
    this.audit = options.audit || null;
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    return db.collection?.(this.collection) || db.table?.(this.collection) || null;
  }

  async register(user, options = {}) {
    const userId = authId(user) ?? options.userId;
    if (userId == null) throw new TypeError('DeviceRegistry.register() requires a user identifier.');
    const deviceId = String(options.deviceId || randomId('device'));
    const now = new Date();
    const doc = {
      id: deviceId, _id: deviceId, user_id: String(userId), tenant_id: options.tenantId == null ? null : String(options.tenantId),
      label: options.label || inferLabel(options), fingerprint: options.fingerprint || null,
      trusted_at: options.trusted ? now : null, trust_expires_at: options.trusted ? futureDate(options.trustTtl || this.trustTtl) : null,
      first_seen_at: now, last_seen_at: now, last_ip_hash: options.ipHash || null, last_user_agent_hash: options.userAgentHash || null,
      assurance_level: Number(options.assuranceLevel || 0), revoked_at: null, created_at: now, updated_at: now,
    };
    const col = this._col();
    let persisted = doc;
    if (col?.findOneAndUpdate) {
      const mutable = { ...doc };
      delete mutable.first_seen_at;
      delete mutable.created_at;
      persisted = unwrapDocument(await col.findOneAndUpdate(
        { _id: deviceId, user_id: String(userId) },
        { $set: mutable, $setOnInsert: { first_seen_at: now, created_at: now } },
        { upsert: true, returnDocument: 'after' },
      )) || doc;
    } else if (col?.updateOne) {
      await col.updateOne({ _id: deviceId, user_id: String(userId) }, { $set: doc }, { upsert: true });
      persisted = await this._findRaw(deviceId) || doc;
    } else this.memory.set(deviceId, doc);
    await this._enforceLimit(String(userId));
    return deepFreeze(normalize(persisted));
  }

  async touch(deviceId, options = {}) {
    const id = String(deviceId || ''); if (!id) return null;
    const now = new Date(); const set = { last_seen_at: now, updated_at: now, ...(options.ipHash ? { last_ip_hash: options.ipHash } : {}), ...(options.userAgentHash ? { last_user_agent_hash: options.userAgentHash } : {}), ...(options.assuranceLevel != null ? { assurance_level: Number(options.assuranceLevel) } : {}) };
    const col = this._col();
    if (col?.findOneAndUpdate) return normalize(unwrapDocument(await col.findOneAndUpdate({ $or: [{ id }, { _id: id }], revoked_at: null }, { $set: set }, { returnDocument: 'after' })));
    if (col?.updateOne) { await col.updateOne({ $or: [{ id }, { _id: id }], revoked_at: null }, { $set: set }); return normalize(await this._findRaw(id)); }
    const doc = this.memory.get(id); if (doc) Object.assign(doc, set); return normalize(doc);
  }

  async trust(deviceId, options = {}) { return await this._update(deviceId, { trusted_at: new Date(), trust_expires_at: futureDate(options.ttl || this.trustTtl), updated_at: new Date() }); }
  async untrust(deviceId, reason = 'untrusted') { return await this._update(deviceId, { trusted_at: null, trust_expires_at: null, trust_reason: reason, updated_at: new Date() }); }
  async revoke(deviceId, reason = 'revoked') { const result = await this._update(deviceId, { revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() }); await this.audit?.record?.('auth:device:revoked', { deviceId: String(deviceId), reason }); return result; }

  async isTrusted(deviceId) {
    const doc = await this.find(deviceId);
    return !!doc && !doc.revokedAt && !!doc.trustedAt && (!doc.trustExpiresAt || new Date(doc.trustExpiresAt).getTime() > Date.now());
  }

  async find(deviceId) {
    const id = String(deviceId || ''); if (!id) return null;
    return normalize(await this._findRaw(id));
  }

  async listForUser(user, options = {}) {
    const userId = String(authId(user) ?? user ?? ''); if (!userId) return [];
    const col = this._col(); let docs = [];
    if (col?.find && typeof col.find({ user_id: userId })?.toArray === 'function') docs = await col.find({ user_id: userId }).sort?.({ last_seen_at: -1 }).limit?.(Number(options.limit || this.maxPerUser)).toArray();
    else if (col?.where) docs = await col.where('user_id', userId).get?.() || [];
    else docs = [...this.memory.values()].filter((entry) => entry.user_id === userId);
    return Object.freeze(docs.map(normalize).filter(Boolean));
  }

  async _findRaw(deviceId) { const id = String(deviceId || ''); const col = this._col(); return col?.findOne ? await col.findOne({ $or: [{ id }, { _id: id }] }) : col?.find ? await col.find(id) : this.memory.get(id) || null; }
  async _update(deviceId, set) {
    const id = String(deviceId || '');
    const col = this._col();
    if (col?.findOneAndUpdate) return normalize(unwrapDocument(await col.findOneAndUpdate({ $or: [{ id }, { _id: id }] }, { $set: set }, { returnDocument: 'after' })));
    if (col?.updateOne) { await col.updateOne({ $or: [{ id }, { _id: id }] }, { $set: set }); return normalize(await this._findRaw(id)); }
    const doc = this.memory.get(id); if (doc) Object.assign(doc, set); return normalize(doc);
  }
  async _enforceLimit(userId) { const docs = await this.listForUser(userId, { limit: this.maxPerUser + 100 }); if (docs.length <= this.maxPerUser) return; const excess = docs.slice(this.maxPerUser); for (const doc of excess) await this.revoke(doc.deviceId, 'device_limit'); }
  async health() { try { const col = this._col(); if (col?.findOne) await col.findOne({ _id: '__health__' }); return { ok: true, collection: this.collection, persistent: !!col, memoryEntries: this.memory.size }; } catch (error) { return { ok: false, collection: this.collection, error: error?.message || String(error) }; } }
  async close() { this.memory.clear(); }
}
function unwrapDocument(value) { return value?.value ?? value?.document ?? value?.record ?? value ?? null; }
function normalize(doc) { if (!doc) return null; return deepFreeze({ deviceId: String(doc.id || doc._id), userId: doc.user_id == null ? null : String(doc.user_id), tenantId: doc.tenant_id == null ? null : String(doc.tenant_id), label: doc.label || null, fingerprint: doc.fingerprint || null, trustedAt: doc.trusted_at || null, trustExpiresAt: doc.trust_expires_at || null, firstSeenAt: doc.first_seen_at || null, lastSeenAt: doc.last_seen_at || null, assuranceLevel: Number(doc.assurance_level || 0), revokedAt: doc.revoked_at || null, revokedReason: doc.revoked_reason || null }); }
function inferLabel(options) { const platform = options.platform || options.userAgent || 'Unknown device'; return String(platform).slice(0, 160); }
export default DeviceRegistry;
