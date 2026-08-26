'use strict';

import { isIP } from 'node:net';
import { authId, safeUser } from '../contracts/authenticatable.js';
import { abilityAllows, futureDate, ipOf, normalizeAbilities, randomId, safeFingerprint, toDate } from '../support.js';

/**
 * Personal-access and refresh-token repository. Existing `tokenId|secret`
 * values remain valid while additive family, rotation, audience, device,
 * tenant, idle-TTL and maximum-use controls are introduced.
 */
export class TokenRepository {
  constructor(options = {}) {
    if (!options.hasher) throw new Error('[auth:tokens] hasher is required');
    this.hasher = options.hasher;
    this.dbResolver = typeof options.db === 'function' ? options.db : () => options.db || null;
    this.collection = options.collection || 'auth_tokens';
    this.logger = options.logger || console;
    this.audit = options.audit || null;
    this.events = options.events || null;
    this.prefix = options.prefix || 'rn_pat_';
    this.refreshPrefix = options.refreshPrefix || 'rn_rft_';
    this.now = options.now || (() => new Date());
    this.reuseDetection = options.reuseDetection !== false;
    this.memory = new Map();
    this.locks = new Map();
    this.stats = { created: 0, validated: 0, rejected: 0, rotated: 0, reused: 0, revoked: 0 };
  }

  _col() { const db = this.dbResolver?.(); return db?.collection?.(this.collection) || db?.table?.(this.collection) || null; }

  async create(user, options = {}) {
    const userId = authId(user) ?? options.userId;
    if (userId == null) throw new Error('[auth:tokens] cannot create a token without a user id');
    const type = String(options.type || 'api');
    const prefix = type === 'refresh' ? this.refreshPrefix : (options.prefix || this.prefix);
    const plain = options.plainTextToken || `${prefix}${await this.hasher.generateToken(options.bytes || 32, 'base64url')}`;
    const tokenId = String(options.id || randomId('tok'));
    const familyId = String(options.familyId || options.family_id || (type === 'refresh' ? randomId('tokfam') : tokenId));
    const now = this.now();
    const expiresAt = toDate(options.expiresAt) || futureDate(options.expiresIn || options.ttl || null);
    const idleExpiresAt = options.idleTtl ? futureDate(options.idleTtl) : toDate(options.idleExpiresAt);
    const doc = {
      id: tokenId, _id: tokenId, user_id: String(userId), tenant_id: nullable(options.tenantId), team_id: nullable(options.teamId),
      name: options.name || 'default', type, token_hash: this.hasher.tokenHash(plain, tokenHashOptions(options)),
      previous_token_hash: null, token_history_hashes: [], last_rotated_at: null,
      hash_method: options.tokenHash || options.hashMethod || null, hash_encoding: options.tokenEncoding || options.encoding || null,
      abilities: normalizeAbilities(options.abilities ?? options.scopes ?? ['*']), scopes: normalizeAbilities(options.scopes ?? options.abilities ?? ['*']),
      family_id: familyId, parent_id: options.parentId || null, generation: Math.max(0, Number(options.generation || 0)),
      audience: normalizeList(options.audience), issuer: options.issuer || null, device_id: nullable(options.deviceId),
      allowed_origins: normalizeList(options.allowedOrigins), allowed_networks: normalizeList(options.allowedNetworks),
      fingerprint: options.req ? safeFingerprint(options.req) : (options.fingerprint || null),
      security_stamp: options.securityStamp || user?.security_stamp || user?.securityStamp || null,
      token_version: Number(options.tokenVersion || 2), max_uses: finiteOrNull(options.maxUses), use_count: 0,
      expires_at: expiresAt, idle_expires_at: idleExpiresAt, last_used_at: null,
      revoked_at: null, revoked_reason: null, compromised_at: null, rotated_to: null,
      created_at: now, updated_at: now, meta: safeMeta(options.meta || options.metadata),
    };
    await this._insert(doc);
    this.stats.created++;
    await this._emit('auth:token:created', publicRecord(doc));
    const full = `${tokenId}|${plain}`;
    return { token: full, plainTextToken: full, accessToken: doc, user: safeUser(user), tokenId, familyId, expiresAt };
  }

  async createRefreshToken(user, options = {}) { return await this.create(user, { ...options, type: 'refresh', abilities: options.abilities || ['token.refresh'] }); }

  async findValid(tokenString, options = {}) {
    const parsed = parseTokenString(tokenString);
    if (!parsed) return this._reject('malformed');
    const now = this.now();
    const hash = this.hasher.tokenHash(parsed.token, tokenHashOptions(options));
    const doc = await this._findById(parsed.id);
    if (!doc) return this._reject('missing');
    if (options.type && doc.type !== options.type) return this._reject('type');
    if (!options.type && (doc.type || 'api') !== 'api') return this._reject('type');
    if (doc.revoked_at) return this._reject(doc.revoked_reason === 'rotated' ? 'rotated' : 'revoked');
    if (doc.expires_at && new Date(doc.expires_at) <= now) return this._reject('expired');
    if (doc.idle_expires_at && new Date(doc.idle_expires_at) <= now) return this._reject('idle_expired');
    if (doc.max_uses != null && Number(doc.use_count || 0) >= Number(doc.max_uses)) return this._reject('max_uses');
    if (!this.hasher.secureCompare(hash, String(doc.token_hash || ''))) return this._reject('invalid');
    if (options.requiredAbilities && !abilityAllows(doc.abilities, options.requiredAbilities)) return this._reject('abilities');
    if (options.audience && !matchesAudience(doc.audience, options.audience)) return this._reject('audience');
    if (options.issuer && doc.issuer && doc.issuer !== options.issuer) return this._reject('issuer');
    if (options.tenantId != null && doc.tenant_id != null && String(doc.tenant_id) !== String(options.tenantId)) return this._reject('tenant');
    if (options.teamId != null && doc.team_id != null && String(doc.team_id) !== String(options.teamId)) return this._reject('team');
    if (options.securityStamp != null && doc.security_stamp != null && String(doc.security_stamp) !== String(options.securityStamp)) return this._reject('security_stamp');
    if (options.req && doc.fingerprint && doc.fingerprint !== safeFingerprint(options.req)) return this._reject('fingerprint');
    if (options.req && doc.allowed_origins?.length && !doc.allowed_origins.includes(String(options.req.headers?.origin || ''))) return this._reject('origin');
    if (options.req && doc.allowed_networks?.length && !networkAllowed(ipOf(options.req), doc.allowed_networks)) return this._reject('network');
    const touched = await this.touch(doc.id || doc._id, {
      idleTtl: options.idleTtl,
      expectedUseCount: doc.use_count,
      maxUses: doc.max_uses,
    });
    if (!touched) return this._reject('concurrent_use_or_max_uses');
    this.stats.validated++;
    return { ...doc, ...(touched || {}), id: String(doc.id || doc._id) };
  }

  async rotateRefreshToken(tokenString, options = {}) {
    const parsed = parseTokenString(tokenString);
    if (!parsed) return { ok: false, reason: 'malformed' };
    const currentHash = this.hasher.tokenHash(parsed.token, tokenHashOptions(options));
    const nextPlain = `${this.refreshPrefix}${await this.hasher.generateToken(options.bytes || 32, 'base64url')}`;
    const nextHash = this.hasher.tokenHash(nextPlain, tokenHashOptions(options));
    const claimed = await this._claimRefresh(parsed.id, currentHash, { ...options, replacementHash: nextHash });
    if (!claimed) {
      const reused = this.reuseDetection ? await this._detectRefreshReuse(parsed.id, currentHash, options) : false;
      return { ok: false, reason: reused ? 'reused' : 'invalid' };
    }
    const tokenId = String(claimed.id || claimed._id);
    const familyId = claimed.family_id || tokenId;
    const generation = Number(claimed.generation || 0) + 1;
    const replacementDoc = {
      ...claimed,
      id: tokenId,
      _id: tokenId,
      token_hash: nextHash,
      previous_token_hash: currentHash,
      generation,
      use_count: Number(claimed.use_count || 0) + 1,
      last_used_at: this.now(),
      last_rotated_at: this.now(),
      rotated_to: tokenId,
      revoked_at: null,
      revoked_reason: null,
    };
    const full = `${tokenId}|${nextPlain}`;
    const replacement = Object.freeze({
      token: full,
      plainTextToken: full,
      accessToken: replacementDoc,
      user: null,
      tokenId,
      familyId,
      expiresAt: claimed.expires_at || null,
    });
    this.stats.rotated++;
    await this._emit('auth:token:rotated', { tokenId, replacementId: tokenId, familyId, userId: claimed.user_id, generation, mode: 'in-place' });
    return { ok: true, previous: publicRecord(claimed), replacement };
  }

  async can(tokenOrDoc, abilities, options = {}) {
    if (!tokenOrDoc) return false;
    const doc = typeof tokenOrDoc === 'string' ? await this.findValid(tokenOrDoc, options) : tokenOrDoc;
    return !!doc && abilityAllows(doc.abilities, abilities);
  }

  async revoke(tokenId, reason = 'revoked') {
    const now = this.now();
    const result = await this._update(String(tokenId), { revoked_at: now, revoked_reason: reason, updated_at: now });
    this.stats.revoked++;
    await this._emit('auth:token:revoked', { tokenId: String(tokenId), reason });
    return result;
  }
  async revokeCurrent(tokenString, reason = 'current_token_revoked') { const parsed = parseTokenString(tokenString); return parsed ? await this.revoke(parsed.id, reason) : false; }

  async revokeFamily(familyId, reason = 'token_family_revoked') {
    if (!familyId) return false;
    const now = this.now();
    const col = this._col();
    if (col?.updateMany) return await col.updateMany({ family_id: String(familyId), revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.family_id === String(familyId) && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
    return true;
  }

  async revokeForUser(user, reason = 'user_tokens_revoked') {
    const identifier = authId(user) ?? user;
    if (identifier == null) return false;
    const userId = String(identifier);
    const col = this._col(); const now = this.now();
    if (col?.updateMany) return await col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.user_id === userId && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
    return true;
  }

  async listForUser(user, options = {}) {
    const identifier = authId(user) ?? user;
    if (identifier == null) return [];
    const userId = String(identifier); const col = this._col(); let docs = [];
    if (col?.find && typeof col.find({ user_id: userId })?.toArray === 'function') docs = await col.find({ user_id: userId }).toArray();
    else if (col?.where) docs = await col.where('user_id', userId).get?.() || [];
    else docs = [...this.memory.values()].filter((entry) => entry.user_id === userId);
    return Object.freeze(docs.filter((entry) => (options.type ? entry.type === options.type : true) && (options.includeRevoked || !entry.revoked_at)).map(publicRecord));
  }

  async pruneExpired({ before = new Date() } = {}) {
    const col = this._col();
    if (col?.deleteMany) return await col.deleteMany({ $or: [{ expires_at: { $lte: before } }, { idle_expires_at: { $lte: before } }] });
    let count = 0;
    for (const [id, doc] of this.memory) if ((doc.expires_at && new Date(doc.expires_at) <= before) || (doc.idle_expires_at && new Date(doc.idle_expires_at) <= before)) { this.memory.delete(id); count++; }
    return { deletedCount: count };
  }

  async touch(id, options = {}) {
    const now = this.now();
    const set = { last_used_at: now, updated_at: now, ...(options.idleTtl ? { idle_expires_at: futureDate(options.idleTtl) } : {}) };
    const query = { $or: [{ id: String(id) }, { _id: String(id) }], revoked_at: null };
    if (options.expectedUseCount != null) query.use_count = Number(options.expectedUseCount);
    else if (options.maxUses != null) query.use_count = { $lt: Number(options.maxUses) };
    const col = this._col();
    if (col?.findOneAndUpdate) {
      const result = await col.findOneAndUpdate(query, { $set: set, $inc: { use_count: 1 } }, { returnDocument: 'after' });
      return unwrapDocument(result);
    }
    if (col?.updateOne) {
      const result = await col.updateOne(query, { $set: set, $inc: { use_count: 1 } });
      return matched(result) ? { ...set, use_count: Number(options.expectedUseCount || 0) + 1 } : null;
    }
    return await this._withLock(String(id), async () => {
      const doc = this.memory.get(String(id));
      if (!doc || doc.revoked_at) return null;
      if (options.expectedUseCount != null && Number(doc.use_count || 0) !== Number(options.expectedUseCount)) return null;
      if (options.maxUses != null && Number(doc.use_count || 0) >= Number(options.maxUses)) return null;
      Object.assign(doc, set, { use_count: Number(doc.use_count || 0) + 1 });
      return { ...doc };
    });
  }

  async _claimRefresh(id, tokenHash, options = {}) {
    const now = this.now();
    const key = String(id);
    const query = { $or: [{ id: key }, { _id: key }], type: 'refresh', token_hash: tokenHash, revoked_at: null, expires_at: { $gt: now } };
    const update = {
      $set: {
        token_hash: options.replacementHash,
        previous_token_hash: tokenHash,
        last_used_at: now,
        last_rotated_at: now,
        updated_at: now,
        rotated_to: key,
        revoked_at: null,
        revoked_reason: null,
      },
      $inc: { use_count: 1, generation: 1 },
      $push: { token_history_hashes: { $each: [tokenHash], $slice: -Math.max(1, Number(options.historyLimit || 8)) } },
    };
    const col = this._col();
    if (col?.findOneAndUpdate) {
      const result = await col.findOneAndUpdate(query, update, { returnDocument: 'before' });
      return unwrapDocument(result);
    }
    if (col?.updateOne) {
      const before = await this._findById(key);
      if (!validRefresh(before, tokenHash, now, this.hasher)) return null;
      const result = await col.updateOne(query, update);
      return matched(result) ? before : null;
    }
    return await this._withLock(key, async () => {
      const doc = this.memory.get(key);
      if (!validRefresh(doc, tokenHash, now, this.hasher)) return null;
      const before = cloneDoc(doc);
      const history = [...(doc.token_history_hashes || []), tokenHash].slice(-Math.max(1, Number(options.historyLimit || 8)));
      Object.assign(doc, {
        token_hash: options.replacementHash,
        previous_token_hash: tokenHash,
        token_history_hashes: history,
        last_used_at: now,
        last_rotated_at: now,
        updated_at: now,
        rotated_to: key,
        revoked_at: null,
        revoked_reason: null,
        use_count: Number(doc.use_count || 0) + 1,
        generation: Number(doc.generation || 0) + 1,
      });
      return before;
    });
  }

  async _detectRefreshReuse(id, tokenHash, options = {}) {
    const doc = await this._findById(id);
    if (!doc || doc.type !== 'refresh') return false;
    const historical = [doc.previous_token_hash, ...(doc.token_history_hashes || [])].filter(Boolean);
    if (!historical.some((value) => this.hasher.secureCompare(tokenHash, String(value)))) return false;
    this.stats.reused++;
    if (doc.family_id) await this.revokeFamily(doc.family_id, 'refresh_token_reuse');
    await this.audit?.tokenReused?.({ type: 'refresh', tokenId: id, familyId: doc.family_id, userId: doc.user_id, req: options.req });
    await this._emit('auth:token:reused', { type: 'refresh', tokenId: id, familyId: doc.family_id || null, userId: doc.user_id });
    return true;
  }

  async _insert(doc) { const col = this._col(); if (col?.insertOne) return await col.insertOne(doc); if (col?.insert) return await col.insert(doc); if (this.memory.has(String(doc.id || doc._id))) throw Object.assign(new Error('Token identifier collision.'), { code: 'AUTH_TOKEN_ID_COLLISION' }); this.memory.set(String(doc.id || doc._id), doc); return doc; }
  async _findById(id) { const col = this._col(); if (col?.findOne) return await col.findOne({ $or: [{ id: String(id) }, { _id: String(id) }] }); if (col?.find) return await col.find(String(id)); return this.memory.get(String(id)) || null; }
  async _update(id, set) { const key = String(id); const col = this._col(); if (col?.updateOne) return await col.updateOne({ $or: [{ id: key }, { _id: key }] }, { $set: set }); if (col?.where) return await col.where('id', key).update(set); const doc = this.memory.get(key); if (doc) Object.assign(doc, set); return !!doc; }
  async _withLock(key, callback) { const previous = this.locks.get(key) || Promise.resolve(); let release; const wait = new Promise((resolve) => { release = resolve; }); const chain = previous.then(() => wait); this.locks.set(key, chain); await previous; try { return await callback(); } finally { release(); if (this.locks.get(key) === chain) this.locks.delete(key); } }
  _reject(reason) { this.stats.rejected++; return null; }
  async _emit(name, payload) { try { return await (this.events?.dispatch?.(name, payload) ?? this.events?.emit?.(name, payload)); } catch { return false; } }
  health() { return { ok: true, collection: this.collection, persistent: !!this._col(), reuseDetection: this.reuseDetection, memoryEntries: this.memory.size, stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
  async close() { this.memory.clear(); this.locks.clear(); }
}

function parseTokenString(tokenString) { if (typeof tokenString !== 'string') return null; const index = tokenString.indexOf('|'); return index > 0 && index < tokenString.length - 1 ? { id: tokenString.slice(0, index), token: tokenString.slice(index + 1) } : null; }
function tokenHashOptions(options = {}) { return { method: options.tokenHash || options.hash || options.hashMethod || options.hash_method, secret: options.tokenSecret || options.secret, encoding: options.tokenEncoding || options.encoding || options.hash_encoding }; }
function safeMeta(meta) { if (!meta || typeof meta !== 'object') return {}; const output = {}; for (const [key, value] of Object.entries(meta)) if (!/token|password|secret|cookie|authorization|hash/i.test(key)) output[key] = value; return output; }
function normalizeList(value) { if (value == null || value === '') return []; return [...new Set((Array.isArray(value) ? value : [value]).map(String).filter(Boolean))]; }
function nullable(value) { return value == null || value === '' ? null : String(value); }
function finiteOrNull(value) { const number = Number(value); return Number.isFinite(number) && number >= 0 ? number : null; }
function matchesAudience(configured, expected) { const list = normalizeList(configured); const required = normalizeList(expected); return !required.length || required.every((value) => list.includes(value)); }
function networkAllowed(ip, ranges) { if (!ip) return false; return ranges.some((range) => String(range) === String(ip) || cidrContains(String(range), String(ip))); }
function cidrContains(range, address) { const [base, prefixText] = range.split('/'); if (!prefixText || isIP(base) !== 4 || isIP(address) !== 4) return false; const prefix = Number(prefixText); if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false; const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0; return (ipv4(base) & mask) === (ipv4(address) & mask); }
function ipv4(value) { return value.split('.').reduce((output, part) => ((output << 8) | Number(part)) >>> 0, 0); }
function publicRecord(doc) { return Object.freeze({ tokenId: String(doc.id || doc._id), userId: String(doc.user_id), type: doc.type || 'api', name: doc.name || 'default', abilities: [...(doc.abilities || [])], familyId: doc.family_id || null, generation: Number(doc.generation || 0), tenantId: doc.tenant_id || null, teamId: doc.team_id || null, deviceId: doc.device_id || null, audience: [...(doc.audience || [])], expiresAt: doc.expires_at || null, idleExpiresAt: doc.idle_expires_at || null, lastUsedAt: doc.last_used_at || null, useCount: Number(doc.use_count || 0), maxUses: doc.max_uses, revokedAt: doc.revoked_at || null, revokedReason: doc.revoked_reason || null, createdAt: doc.created_at || null }); }
function unwrapDocument(value) { if (!value) return null; return Object.prototype.hasOwnProperty.call(value, 'value') ? value.value : value; }
function matched(value) { if (value === true) return true; return Number(value?.matchedCount ?? value?.matched ?? value?.n ?? value?.modifiedCount ?? 0) > 0; }
function validRefresh(doc, tokenHash, now, hasher) { return !!doc && doc.type === 'refresh' && !doc.revoked_at && hasher.secureCompare(tokenHash, String(doc.token_hash || '')) && (!doc.expires_at || new Date(doc.expires_at) > now); }
function cloneDoc(value) { try { return structuredClone(value); } catch { return { ...value, token_history_hashes: [...(value.token_history_hashes || [])] }; } }
export default TokenRepository;
