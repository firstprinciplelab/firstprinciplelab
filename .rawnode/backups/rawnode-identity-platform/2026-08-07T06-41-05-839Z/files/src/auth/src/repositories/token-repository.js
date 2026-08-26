'use strict';

import { authId, safeUser } from '../contracts/authenticatable.js';
import { abilityAllows, futureDate, normalizeAbilities, randomId, safeFingerprint, toDate } from '../support.js';

export class TokenRepository {
  constructor({ hasher, db = null, collection = 'auth_tokens', logger = console, prefix = 'rn_pat_', now = () => new Date() } = {}) {
    if (!hasher) throw new Error('[auth:tokens] hasher is required');
    this.hasher = hasher;
    this.dbResolver = typeof db === 'function' ? db : () => db;
    this.collection = collection;
    this.logger = logger || console;
    this.prefix = prefix;
    this.now = now;
    this.memory = new Map();
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    if (typeof db.collection === 'function') return db.collection(this.collection);
    if (typeof db.table === 'function') return db.table(this.collection);
    return null;
  }

  async create(user, options = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:tokens] cannot create a token without a user id');

    const plain = options.plainTextToken || `${this.prefix}${await this.hasher.generateToken(options.bytes || 32, 'base64url')}`;
    const tokenId = options.id || randomId('tok');
    const now = this.now();
    const doc = {
      id: tokenId,
      _id: tokenId,
      user_id: String(userId),
      name: options.name || 'default',
      type: options.type || 'api',
      token_hash: this.hasher.tokenHash(plain, tokenHashOptions(options)),
      abilities: normalizeAbilities(options.abilities ?? options.scopes ?? ['*']),
      meta: safeMeta(options.meta),
      fingerprint: options.req ? safeFingerprint(options.req) : (options.fingerprint || null),
      expires_at: toDate(options.expiresAt) || futureDate(options.expiresIn || options.ttl || null),
      last_used_at: null,
      revoked_at: null,
      created_at: now,
      updated_at: now,
    };

    await this._insert(doc);

    return {
      token: `${tokenId}|${plain}`,
      plainTextToken: `${tokenId}|${plain}`,
      accessToken: doc,
      user: safeUser(user),
    };
  }

  async findValid(tokenString, { type = 'api', requiredAbilities = null, req = null } = {}) {
    const parsed = parseTokenString(tokenString);
    if (!parsed) return null;

    const doc = await this._findById(parsed.id);
    if (!doc || doc.type !== type) return null;
    if (doc.revoked_at) return null;
    if (doc.expires_at && new Date(doc.expires_at) <= new Date()) return null;

    const hash = this.hasher.tokenHash(parsed.token, tokenHashOptions(doc));
    if (!this.hasher.secureCompare(hash, doc.token_hash)) return null;
    if (requiredAbilities && !abilityAllows(doc.abilities, requiredAbilities)) return null;

    if (req && doc.fingerprint && doc.fingerprint !== safeFingerprint(req)) return null;

    await this.touch(doc.id || doc._id);
    return doc;
  }

  async can(tokenOrDoc, abilities) {
    if (!tokenOrDoc) return false;
    const doc = typeof tokenOrDoc === 'string' ? await this.findValid(tokenOrDoc) : tokenOrDoc;
    return !!doc && abilityAllows(doc.abilities, abilities);
  }

  async revoke(tokenId, reason = null) {
    const now = this.now();
    await this._update(String(tokenId), { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async revokeCurrent(tokenString, reason = 'current_token_revoked') {
    const parsed = parseTokenString(tokenString);
    if (parsed) await this.revoke(parsed.id, reason);
  }

  async revokeForUser(user, reason = 'user_tokens_revoked') {
    const userId = String(authId(user));
    const col = this._col();
    const now = this.now();
    if (col?.updateMany) return col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.user_id === userId && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async pruneExpired({ before = new Date() } = {}) {
    const col = this._col();
    if (col?.deleteMany) return col.deleteMany({ expires_at: { $lte: before } });
    let count = 0;
    for (const [id, doc] of this.memory) {
      if (doc.expires_at && new Date(doc.expires_at) <= before) { this.memory.delete(id); count++; }
    }
    return { deletedCount: count };
  }

  async touch(id) {
    await this._update(String(id), { last_used_at: this.now(), updated_at: this.now() });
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

function parseTokenString(tokenString) {
  if (typeof tokenString !== 'string') return null;
  const idx = tokenString.indexOf('|');
  if (idx <= 0 || idx === tokenString.length - 1) return null;
  return { id: tokenString.slice(0, idx), token: tokenString.slice(idx + 1) };
}

function tokenHashOptions(options = {}) {
  return {
    method: options.tokenHash || options.hash || options.hashMethod,
    secret: options.tokenSecret || options.secret,
    encoding: options.tokenEncoding || options.encoding,
  };
}

function safeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/token|password|secret|cookie|authorization|hash/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}
