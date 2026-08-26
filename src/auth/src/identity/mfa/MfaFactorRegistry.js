'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { randomId } from '../../support.js';
import { deepFreeze } from '../support.js';

export class MfaFactorRegistry {
  constructor(options = {}) {
    this.dbResolver = typeof options.db === 'function' ? options.db : () => options.db || null;
    this.collection = options.collection || 'auth_mfa_factors';
    this.memory = new Map();
    this.encrypt = options.encrypt || ((value) => value);
    this.decrypt = options.decrypt || ((value) => value);
  }
  _col() { const db = this.dbResolver?.(); return db?.collection?.(this.collection) || db?.table?.(this.collection) || null; }
  async enroll(user, type, payload = {}, options = {}) {
    const userId = authId(user) ?? options.userId; if (userId == null) throw new TypeError('MFA factor requires a user identifier.');
    const id = String(options.id || randomId('mfa'));
    const now = new Date();
    const doc = { id, _id: id, user_id: String(userId), tenant_id: options.tenantId == null ? null : String(options.tenantId), type: String(type), label: options.label || String(type), state: options.confirmed ? 'confirmed' : 'pending', secret: payload.secret == null ? null : await this.encrypt(payload.secret, { purpose: 'mfa', userId: String(userId), factorId: id }), credential: payload.credential || null, recovery_hashes: payload.recoveryHashes || [], metadata: payload.metadata || {}, created_at: now, confirmed_at: options.confirmed ? now : null, last_used_at: null, revoked_at: null, updated_at: now };
    const col = this._col(); if (col?.insertOne) await col.insertOne(doc); else if (col?.insert) await col.insert(doc); else this.memory.set(id, doc);
    return normalize(doc);
  }
  async confirm(id) { return await this._update(id, { state: 'confirmed', confirmed_at: new Date(), updated_at: new Date() }); }
  async revoke(id, reason = 'revoked') { return await this._update(id, { state: 'revoked', revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() }); }
  async touch(id, metadata = {}) { return await this._update(id, { last_used_at: new Date(), metadata: { ...(metadata || {}) }, updated_at: new Date() }); }
  async find(id, options = {}) { const doc = await this._find(id); if (!doc) return null; const output = normalize(doc); if (options.includeSecret && doc.secret != null) output.secret = await this.decrypt(doc.secret, { purpose: 'mfa', userId: doc.user_id, factorId: doc.id || doc._id }); return deepFreeze(output); }
  async listForUser(user, options = {}) { const userId = String(authId(user) ?? user ?? ''); if (!userId) return []; const col = this._col(); let docs = []; if (col?.find && typeof col.find({ user_id: userId })?.toArray === 'function') docs = await col.find({ user_id: userId }).toArray(); else if (col?.where) docs = await col.where('user_id', userId).get?.() || []; else docs = [...this.memory.values()].filter((entry) => entry.user_id === userId); const filtered = options.includeRevoked ? docs : docs.filter((entry) => !entry.revoked_at); return Object.freeze(filtered.map(normalize)); }
  async _find(id) { const key = String(id); const col = this._col(); if (col?.findOne) return await col.findOne({ $or: [{ id: key }, { _id: key }] }); if (col?.find) return await col.find(key); return this.memory.get(key) || null; }
  async _update(id, set) {
    const key = String(id);
    const col = this._col();
    if (col?.findOneAndUpdate) {
      const result = unwrapDocument(await col.findOneAndUpdate({ $or: [{ id: key }, { _id: key }] }, { $set: set }, { returnDocument: 'after' }));
      return normalize(result);
    }
    if (col?.updateOne) {
      await col.updateOne({ $or: [{ id: key }, { _id: key }] }, { $set: set });
      return normalize(await this._find(key));
    }
    const doc = this.memory.get(key);
    if (doc) Object.assign(doc, set);
    return normalize(doc);
  }
  async health() { return { ok: true, collection: this.collection, persistent: !!this._col(), memoryEntries: this.memory.size }; }
  async close() { this.memory.clear(); }
}
function unwrapDocument(value) { return value?.value ?? value?.document ?? value?.record ?? value ?? null; }
function normalize(doc) { if (!doc) return null; return { factorId: String(doc.id || doc._id), userId: String(doc.user_id), tenantId: doc.tenant_id == null ? null : String(doc.tenant_id), type: doc.type, label: doc.label || null, state: doc.state || (doc.confirmed_at ? 'confirmed' : 'pending'), credential: doc.credential || null, recoveryHashes: [...(doc.recovery_hashes || [])], metadata: { ...(doc.metadata || {}) }, createdAt: doc.created_at || null, confirmedAt: doc.confirmed_at || null, lastUsedAt: doc.last_used_at || null, revokedAt: doc.revoked_at || null }; }
export default MfaFactorRegistry;
