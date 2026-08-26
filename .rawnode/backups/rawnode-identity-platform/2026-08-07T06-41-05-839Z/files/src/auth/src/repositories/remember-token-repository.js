'use strict';

import { authId } from '../contracts/authenticatable.js';
import { futureDate, randomId, safeFingerprint, toDate } from '../support.js';

export class RememberTokenRepository {
  constructor({ hasher, db = null, collection = 'auth_remember_tokens', cookieName = 'rawnode_remember', ttl = '30d' } = {}) {
    if (!hasher) throw new Error('[auth:remember] hasher is required');
    this.hasher = hasher;
    this.dbResolver = typeof db === 'function' ? db : () => db;
    this.collection = collection;
    this.cookieName = cookieName;
    this.ttl = ttl;
    this.memory = new Map();
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    if (typeof db.collection === 'function') return db.collection(this.collection);
    if (typeof db.table === 'function') return db.table(this.collection);
    return null;
  }

  async create(user, { req = null, expiresAt = null, ttl = this.ttl } = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:remember] cannot create token without user id');
    const selector = randomId('rem');
    const validator = await this.hasher.generateToken(32, 'base64url');
    const doc = {
      id: selector,
      _id: selector,
      user_id: String(userId),
      validator_hash: this.hasher.tokenHash(validator, { method: 'hmac-sha256' }),
      fingerprint: req ? safeFingerprint(req) : null,
      expires_at: toDate(expiresAt) || futureDate(ttl),
      used_at: null,
      revoked_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    };
    await this._insert(doc);
    return { token: `${selector}|${validator}`, selector, expiresAt: doc.expires_at };
  }

  async consume(tokenString, { req = null, rotate = true } = {}) {
    const parsed = parseRemember(tokenString);
    if (!parsed) return null;
    const doc = await this._findById(parsed.selector);
    if (!doc || doc.revoked_at) return null;
    if (doc.expires_at && new Date(doc.expires_at) <= new Date()) return null;
    if (doc.fingerprint && req && doc.fingerprint !== safeFingerprint(req)) return null;

    const hash = this.hasher.tokenHash(parsed.validator, { method: 'hmac-sha256' });
    if (!this.hasher.secureCompare(hash, doc.validator_hash)) return null;

    await this._update(doc.id || doc._id, { used_at: new Date(), updated_at: new Date(), ...(rotate ? { revoked_at: new Date(), revoked_reason: 'rotated' } : {}) });
    return { userId: doc.user_id, tokenId: doc.id || doc._id, rotate };
  }

  async revoke(tokenStringOrId, reason = 'revoked') {
    const parsed = parseRemember(tokenStringOrId);
    const id = parsed ? parsed.selector : tokenStringOrId;
    if (!id) return;
    await this._update(String(id), { revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() });
  }

  async revokeForUser(user, reason = 'user_remember_tokens_revoked') {
    const userId = String(authId(user));
    const col = this._col();
    const now = new Date();
    if (col?.updateMany) return col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.user_id === userId && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async _insert(doc) {
    const col = this._col();
    if (col?.insertOne) return col.insertOne(doc);
    if (col?.insert) return col.insert(doc);
    this.memory.set(String(doc.id || doc._id), doc);
  }

  async _findById(id) {
    const col = this._col();
    if (col?.findOne) return col.findOne({ $or: [{ id: String(id) }, { _id: String(id) }] });
    if (col?.find) return col.find(String(id));
    return this.memory.get(String(id)) || null;
  }

  async _update(id, set) {
    const col = this._col();
    if (col?.updateOne) return col.updateOne({ $or: [{ id }, { _id: id }] }, { $set: set });
    if (col?.where) return col.where('id', id).update(set);
    const doc = this.memory.get(id);
    if (doc) Object.assign(doc, set);
  }
}

function parseRemember(tokenString) {
  if (typeof tokenString !== 'string') return null;
  const idx = tokenString.indexOf('|');
  if (idx <= 0 || idx === tokenString.length - 1) return null;
  return { selector: tokenString.slice(0, idx), validator: tokenString.slice(idx + 1) };
}
