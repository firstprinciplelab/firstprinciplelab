'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { deepFreeze, randomId } from '../support.js';

export class PasskeyRepository {
  constructor(options = {}) {
    this.dbResolver = typeof options.db === 'function' ? options.db : () => options.db || null;
    this.collection = options.collection || 'auth_passkeys';
    this.maxPerUser = Math.max(1, Number(options.maxPerUser ?? 20));
    this.memory = new Map();
  }
  _col() { const db = this.dbResolver?.(); return db?.collection?.(this.collection) || db?.table?.(this.collection) || null; }
  async create(user, credential, options = {}) {
    const userId = authId(user) ?? options.userId;
    if (userId == null) throw new TypeError('Passkey credential requires a user identifier.');
    const id = String(credential.credentialId || credential.id || randomId('passkey'));
    const now = new Date();
    const doc = {
      id, _id: id, user_id: String(userId), tenant_id: options.tenantId == null ? null : String(options.tenantId),
      name: options.name || options.label || 'Passkey', credential_public_key: credential.credentialPublicKey || null,
      public_key_jwk: credential.publicKeyJwk || null, sign_count: Number(credential.signCount || 0), aaguid: credential.aaguid || null,
      fmt: credential.fmt || null, transports: [...(credential.transports || [])], backup_eligible: credential.backupEligible === true,
      backup_state: credential.backupState === true, user_verified: credential.userVerified === true, created_at: now, last_used_at: null,
      revoked_at: null, updated_at: now, metadata: options.metadata || {},
    };
    const col = this._col();
    if (col?.insertOne) await col.insertOne(doc); else if (col?.insert) await col.insert(doc); else this.memory.set(id, doc);
    await this._enforceLimit(String(userId));
    return normalize(doc);
  }
  async find(id) { const key = String(id || ''); if (!key) return null; const col = this._col(); const doc = col?.findOne ? await col.findOne({ $or: [{ id: key }, { _id: key }] }) : col?.find ? await col.find(key) : this.memory.get(key); return normalize(doc); }
  async listForUser(user, options = {}) { const userId = String(authId(user) ?? user ?? ''); if (!userId) return []; const col = this._col(); let docs = []; if (col?.find && typeof col.find({ user_id: userId })?.toArray === 'function') docs = await col.find({ user_id: userId }).toArray(); else if (col?.where) docs = await col.where('user_id', userId).get?.() || []; else docs = [...this.memory.values()].filter((entry) => entry.user_id === userId); return Object.freeze(docs.filter((entry) => options.includeRevoked || !entry.revoked_at).map(normalize)); }
  async updateCounter(id, signCount, metadata = {}) { return await this._update(id, { sign_count: Number(signCount || 0), last_used_at: new Date(), backup_state: metadata.backupState === true, user_verified: metadata.userVerified === true, updated_at: new Date() }); }
  async rename(id, name) { return await this._update(id, { name: String(name).slice(0, 160), updated_at: new Date() }); }
  async revoke(id, reason = 'revoked') { return await this._update(id, { revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() }); }
  async _update(id, set) {
    const key = String(id);
    const col = this._col();
    if (col?.findOneAndUpdate) return normalize(unwrapDocument(await col.findOneAndUpdate({ $or: [{ id: key }, { _id: key }] }, { $set: set }, { returnDocument: 'after' })));
    if (col?.updateOne) { await col.updateOne({ $or: [{ id: key }, { _id: key }] }, { $set: set }); return await this.find(key); }
    const doc = this.memory.get(key); if (doc) Object.assign(doc, set); return normalize(doc);
  }
  async _enforceLimit(userId) { const docs = await this.listForUser(userId, { includeRevoked: false }); if (docs.length <= this.maxPerUser) return; const ordered = [...docs].sort((a, b) => new Date(a.lastUsedAt || a.createdAt || 0) - new Date(b.lastUsedAt || b.createdAt || 0)); for (const credential of ordered.slice(0, docs.length - this.maxPerUser)) await this.revoke(credential.credentialId, 'credential_limit'); }
  async health() { return { ok: true, persistent: !!this._col(), collection: this.collection, memoryEntries: this.memory.size }; }
  async close() { this.memory.clear(); }
}
function unwrapDocument(value) { return value?.value ?? value?.document ?? value?.record ?? value ?? null; }
function normalize(doc) { if (!doc) return null; return deepFreeze({ credentialId: String(doc.id || doc._id), userId: String(doc.user_id), tenantId: doc.tenant_id == null ? null : String(doc.tenant_id), name: doc.name || 'Passkey', credentialPublicKey: doc.credential_public_key || null, publicKeyJwk: doc.public_key_jwk || null, signCount: Number(doc.sign_count || 0), aaguid: doc.aaguid || null, fmt: doc.fmt || null, transports: [...(doc.transports || [])], backupEligible: doc.backup_eligible === true, backupState: doc.backup_state === true, userVerified: doc.user_verified === true, createdAt: doc.created_at || null, lastUsedAt: doc.last_used_at || null, revokedAt: doc.revoked_at || null, revokedReason: doc.revoked_reason || null, metadata: { ...(doc.metadata || {}) } }); }
export default PasskeyRepository;
