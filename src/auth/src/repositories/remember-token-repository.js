'use strict';

import { authId } from '../contracts/authenticatable.js';
import { futureDate, randomId, safeFingerprint, toDate } from '../support.js';

/**
 * Selector/validator remember-token repository.
 *
 * Rotation is performed in-place by default: the selector/family remain stable
 * while the validator hash changes in the same atomic compare-and-update. This
 * removes the claim-then-insert failure window and still preserves the original
 * `selector|validator` cookie format. Recent validator hashes are retained only
 * for replay detection and can never be used to authenticate.
 */
export class RememberTokenRepository {
  constructor(options = {}) {
    if (!options.hasher) throw new Error('[auth:remember] hasher is required');
    this.hasher = options.hasher;
    this.dbResolver = typeof options.db === 'function' ? options.db : () => options.db || null;
    this.collection = options.collection || 'auth_remember_tokens';
    this.cookieName = options.cookieName || options.cookie || 'rawnode_remember';
    this.ttl = options.ttl || '30d';
    this.rotate = options.rotate !== false;
    this.rotationMode = options.rotationMode || 'in-place';
    this.reuseDetection = options.reuseDetection !== false;
    this.historyLimit = Math.max(1, Number(options.historyLimit || 8));
    this.bindFingerprint = options.bindFingerprint === true;
    this.audit = options.audit || null;
    this.events = options.events || null;
    this.memory = new Map();
    this.locks = new Map();
    this.stats = { created: 0, consumed: 0, rotated: 0, invalid: 0, reused: 0, revoked: 0, rotationFailures: 0 };
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    if (typeof db.collection === 'function') return db.collection(this.collection);
    if (typeof db.table === 'function') return db.table(this.collection);
    return null;
  }

  async create(user, options = {}) {
    const userId = authId(user) ?? options.userId;
    if (userId == null) throw new Error('[auth:remember] cannot create token without user id');
    const selector = String(options.selector || randomId('rem'));
    const validator = options.validator || await this.hasher.generateToken(32, 'base64url');
    const now = new Date();
    const familyId = String(options.familyId || options.family_id || randomId('remfam'));
    const generation = Math.max(0, Number(options.generation || 0));
    const doc = {
      id: selector,
      _id: selector,
      user_id: String(userId),
      family_id: familyId,
      generation,
      validator_hash: this._hash(validator),
      validator_history_hashes: [],
      previous_validator_hash: null,
      fingerprint: options.fingerprint ?? (options.req && this.bindFingerprint ? safeFingerprint(options.req) : null),
      expires_at: toDate(options.expiresAt) || futureDate(options.ttl || this.ttl),
      used_at: null,
      last_rotated_at: null,
      revoked_at: null,
      revoked_reason: null,
      rotated_to: null,
      rotated_from: options.rotatedFrom || null,
      created_at: now,
      updated_at: now,
      metadata: safeMetadata(options.metadata || {}),
    };
    await this._insert(doc);
    this.stats.created++;
    await this._emit('auth:remember:created', { userId: doc.user_id, tokenId: selector, familyId, generation });
    return Object.freeze({ token: `${selector}|${validator}`, selector, tokenId: selector, familyId, generation, expiresAt: doc.expires_at });
  }

  async consume(tokenString, options = {}) {
    return await this.consumeAndRotate(tokenString, { ...options, rotate: options.rotate ?? this.rotate });
  }

  async consumeAndRotate(tokenString, options = {}) {
    const parsed = parseRemember(tokenString);
    if (!parsed) { this.stats.invalid++; return null; }
    const validatorHash = this._hash(parsed.validator);
    const fingerprint = options.req && this.bindFingerprint ? safeFingerprint(options.req) : null;
    const rotate = options.rotate !== false;
    const nextValidator = rotate ? await this.hasher.generateToken(32, 'base64url') : null;
    const replacementHash = rotate ? this._hash(nextValidator) : null;

    let claimed;
    try {
      claimed = await this._claim(parsed.selector, validatorHash, {
        fingerprint,
        rotate,
        replacementHash,
      });
    } catch (error) {
      this.stats.rotationFailures++;
      await this._emit('auth:remember:rotation-failed', { tokenId: parsed.selector, code: error?.code || null });
      throw Object.assign(error, { code: error?.code || 'AUTH_REMEMBER_ROTATION_FAILED' });
    }

    if (!claimed) {
      this.stats.invalid++;
      if (this.reuseDetection) await this._detectReuse(parsed.selector, validatorHash, options);
      return null;
    }

    this.stats.consumed++;
    const tokenId = String(claimed.id || claimed._id);
    const familyId = claimed.family_id || randomId('remfam');
    if (!rotate) {
      await this._emit('auth:remember:consumed', { userId: claimed.user_id, tokenId, familyId });
      return Object.freeze({ userId: claimed.user_id, tokenId, familyId, rotate: false, replacement: null });
    }

    const generation = Number(claimed.generation || 0) + 1;
    const replacement = Object.freeze({
      token: `${tokenId}|${nextValidator}`,
      selector: tokenId,
      tokenId,
      familyId,
      generation,
      expiresAt: claimed.expires_at,
    });
    this.stats.rotated++;
    await this._emit('auth:remember:rotated', {
      userId: claimed.user_id,
      tokenId,
      replacementId: tokenId,
      familyId,
      generation,
      mode: 'in-place',
    });
    return Object.freeze({
      userId: claimed.user_id,
      tokenId,
      familyId,
      rotate: true,
      replacement,
      token: replacement.token,
      expiresAt: replacement.expiresAt,
    });
  }

  async revoke(tokenStringOrId, reason = 'revoked') {
    const parsed = parseRemember(tokenStringOrId);
    const id = parsed ? parsed.selector : tokenStringOrId;
    if (!id) return false;
    const result = await this._update(String(id), { revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() });
    if (matched(result)) this.stats.revoked++;
    return result;
  }

  async revokeFamily(familyId, reason = 'family_revoked') {
    if (!familyId) return false;
    const now = new Date();
    const col = this._col();
    if (col?.updateMany) return await col.updateMany({ family_id: String(familyId), revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    let count = 0;
    for (const doc of this.memory.values()) {
      if (doc.family_id === String(familyId) && !doc.revoked_at) { Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now }); count++; }
    }
    return { matchedCount: count, modifiedCount: count };
  }

  async revokeForUser(user, reason = 'user_remember_tokens_revoked') {
    const identifier = authId(user) ?? user;
    if (identifier == null) return false;
    const userId = String(identifier);
    const col = this._col();
    const now = new Date();
    if (col?.updateMany) return await col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    let count = 0;
    for (const doc of this.memory.values()) {
      if (doc.user_id === userId && !doc.revoked_at) { Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now }); count++; }
    }
    return { matchedCount: count, modifiedCount: count };
  }

  async listForUser(user, options = {}) {
    const identifier = authId(user) ?? user;
    if (identifier == null) return [];
    const userId = String(identifier);
    const col = this._col();
    let docs = [];
    if (col?.find && typeof col.find({ user_id: userId })?.toArray === 'function') docs = await col.find({ user_id: userId }).toArray();
    else if (col?.where) docs = await col.where('user_id', userId).get?.() || [];
    else docs = [...this.memory.values()].filter((entry) => entry.user_id === userId);
    return Object.freeze(docs.filter((entry) => options.includeRevoked || !entry.revoked_at).map(publicRecord));
  }

  async _claim(id, validatorHash, options = {}) {
    const col = this._col();
    const now = new Date();
    const key = String(id);
    const query = {
      $or: [{ id: key }, { _id: key }],
      validator_hash: validatorHash,
      revoked_at: null,
      expires_at: { $gt: now },
    };
    if (options.fingerprint) query.fingerprint = options.fingerprint;

    const update = options.rotate
      ? {
          $set: {
            validator_hash: options.replacementHash,
            previous_validator_hash: validatorHash,
            used_at: now,
            last_rotated_at: now,
            updated_at: now,
            revoked_reason: null,
            rotated_to: key,
          },
          $inc: { generation: 1 },
          $push: { validator_history_hashes: { $each: [validatorHash], $slice: -this.historyLimit } },
        }
      : { $set: { used_at: now, updated_at: now } };

    if (col?.findOneAndUpdate) {
      const result = await col.findOneAndUpdate(query, update, { returnDocument: 'before' });
      return unwrapDocument(result);
    }
    if (col?.findAndModify) {
      const result = await col.findAndModify(query, update, { returnOriginal: true });
      return unwrapDocument(result);
    }
    if (col?.updateOne) {
      const before = await this._findById(key);
      if (!eligible(before, validatorHash, options.fingerprint, this.hasher)) return null;
      const result = await col.updateOne(query, update);
      return matched(result) ? before : null;
    }

    return await this._withLock(key, async () => {
      const doc = this.memory.get(key);
      if (!eligible(doc, validatorHash, options.fingerprint, this.hasher)) return null;
      const before = cloneDoc(doc);
      if (options.rotate) {
        const history = [...(doc.validator_history_hashes || []), validatorHash].slice(-this.historyLimit);
        Object.assign(doc, {
          validator_hash: options.replacementHash,
          previous_validator_hash: validatorHash,
          validator_history_hashes: history,
          generation: Number(doc.generation || 0) + 1,
          used_at: now,
          last_rotated_at: now,
          updated_at: now,
          revoked_reason: null,
          rotated_to: key,
        });
      } else {
        Object.assign(doc, { used_at: now, updated_at: now });
      }
      return before;
    });
  }

  async _detectReuse(id, validatorHash, options = {}) {
    const doc = await this._findById(id);
    if (!doc) return false;
    const historical = [doc.previous_validator_hash, ...(doc.validator_history_hashes || [])].filter(Boolean);
    if (!historical.some((value) => this.hasher.secureCompare(String(value), validatorHash))) return false;
    this.stats.reused++;
    if (doc.family_id) await this.revokeFamily(doc.family_id, 'remember_token_reuse');
    await this.audit?.tokenReused?.({ type: 'remember', userId: doc.user_id, tokenId: id, familyId: doc.family_id, req: options.req });
    await this._emit('auth:remember:reused', { userId: doc.user_id, tokenId: id, familyId: doc.family_id || null });
    return true;
  }

  async _insert(doc) {
    const col = this._col();
    if (col?.insertOne) return await col.insertOne(doc);
    if (col?.insert) return await col.insert(doc);
    if (this.memory.has(String(doc.id || doc._id))) throw Object.assign(new Error('Remember token selector collision.'), { code: 'AUTH_REMEMBER_SELECTOR_COLLISION' });
    this.memory.set(String(doc.id || doc._id), doc);
    return doc;
  }

  async _findById(id) {
    const col = this._col();
    if (col?.findOne) return await col.findOne({ $or: [{ id: String(id) }, { _id: String(id) }] });
    if (col?.find) return await col.find(String(id));
    return this.memory.get(String(id)) || null;
  }

  async _update(id, set) {
    const key = String(id);
    const col = this._col();
    if (col?.updateOne) return await col.updateOne({ $or: [{ id: key }, { _id: key }] }, { $set: set });
    if (col?.where) return await col.where('id', key).update(set);
    const doc = this.memory.get(key);
    if (doc) Object.assign(doc, set);
    return !!doc;
  }

  async _withLock(key, callback) {
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    const chain = previous.then(() => wait);
    this.locks.set(key, chain);
    await previous;
    try { return await callback(); }
    finally { release(); if (this.locks.get(key) === chain) this.locks.delete(key); }
  }

  _hash(value) { return this.hasher.tokenHash(value, { method: 'hmac-sha256' }); }
  async _emit(name, payload) { try { return await (this.events?.dispatch?.(name, payload) ?? this.events?.emit?.(name, payload)); } catch { return false; } }
  health() { return { ok: true, collection: this.collection, persistent: !!this._col(), rotate: this.rotate, rotationMode: this.rotationMode, atomicRotation: true, reuseDetection: this.reuseDetection, historyLimit: this.historyLimit, memoryEntries: this.memory.size, stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
  async close() { this.memory.clear(); this.locks.clear(); }
}

function parseRemember(tokenString) { if (typeof tokenString !== 'string') return null; const index = tokenString.indexOf('|'); return index > 0 && index < tokenString.length - 1 ? { selector: tokenString.slice(0, index), validator: tokenString.slice(index + 1) } : null; }
function publicRecord(doc) { return Object.freeze({ tokenId: String(doc.id || doc._id), userId: String(doc.user_id), familyId: doc.family_id || null, generation: Number(doc.generation || 0), expiresAt: doc.expires_at || null, usedAt: doc.used_at || null, lastRotatedAt: doc.last_rotated_at || null, revokedAt: doc.revoked_at || null, revokedReason: doc.revoked_reason || null, createdAt: doc.created_at || null }); }
function eligible(doc, validatorHash, fingerprint, hasher) { if (!doc || doc.revoked_at || !doc.expires_at || new Date(doc.expires_at).getTime() <= Date.now()) return false; if (!hasher.secureCompare(String(doc.validator_hash || ''), validatorHash)) return false; if (fingerprint && doc.fingerprint !== fingerprint) return false; return true; }
function unwrapDocument(value) { if (!value) return null; if (Object.prototype.hasOwnProperty.call(value, 'value')) return value.value; return value; }
function matched(value) { if (value === true) return true; return Number(value?.matchedCount ?? value?.matched ?? value?.n ?? value?.modifiedCount ?? 0) > 0; }
function cloneDoc(value) { try { return structuredClone(value); } catch { return { ...value, validator_history_hashes: [...(value.validator_history_hashes || [])] }; } }
function safeMetadata(value) { const output = {}; for (const [key, item] of Object.entries(value && typeof value === 'object' ? value : {})) if (!/token|password|secret|cookie|authorization|hash/i.test(key)) output[key] = item; return output; }

export default RememberTokenRepository;
