'use strict';

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { UserProvider } from './user-provider.js';

const subtle = globalThis.crypto?.subtle ?? null;
const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const BLOCKED_FIELDS = new Set(['__proto__', 'prototype', 'constructor']);

export class MongoUserProvider extends UserProvider {
  constructor(dbResolver, hasher, options = {}) {
    super();
    if (typeof dbResolver !== 'function') throw new TypeError('[auth][mongo-provider] dbResolver must be a function.');
    this.dbResolver = dbResolver;
    this.hasher = hasher;
    this.options = { ...options };
    this.collection = options.collection || 'users';
    this.idField = options.idField || '_id';
    this.passwordField = options.passwordField || 'password_hash';
    this.rememberTokenField = options.rememberTokenField || 'remember_token';
    this.apiTokenHashField = options.apiTokenHashField || 'api_token_hash';
    this.securityStampField = options.securityStampField || 'security_stamp';
    this.tenantField = options.tenantField || null;
    this.objectId = options.objectId !== false;
    this.ObjectId = options.ObjectId || options.objectIdClass || null;
    this._objectIdPromise = null;
  }

  _col() {
    const db = this.dbResolver();
    if (!db || typeof db.collection !== 'function') throw Object.assign(new Error('[auth][mongo-provider] database binding does not expose collection().'), { code: 'AUTH_MONGO_DATABASE_UNAVAILABLE' });
    return db.collection(this.collection);
  }
  async _normalizeId(value) { return await maybeObjectId(value, this.objectId && this.idField === '_id', this); }
  _identifier(user) { return user?.[this.idField] ?? user?._id ?? user?.id ?? null; }

  async retrieveById(identifier, context = {}) {
    const filter = { [this.idField]: await this._normalizeId(identifier) };
    appendTenant(filter, this.tenantField, context);
    const doc = await this._col().findOne(filter, operationOptions(context));
    return normalizeUser(doc, this.idField);
  }

  async retrieveByToken(identifier, token, type = 'api', context = {}) {
    if (!token) return null;
    const user = identifier == null ? null : await this.retrieveById(identifier, context);
    if (!user) return null;
    if (type === 'remember') {
      const stored = user[this.rememberTokenField];
      return stored && this.hasher.secureCompare(String(stored), String(token)) ? user : null;
    }
    const storedHash = user[this.apiTokenHashField];
    if (!storedHash) return null;
    const tokenHash = this.hasher.tokenHash
      ? this.hasher.tokenHash(String(token), { method: this.options.tokenHash || 'sha256' })
      : await sha256Hex(token);
    return this.hasher.secureCompare(String(storedHash), String(tokenHash)) ? user : null;
  }

  async updateRememberToken(user, token, context = {}) { return await this.updateToken(user, token, { ...context, type: 'remember' }); }

  async retrieveByCredentials(credentials, context = {}) {
    if (!credentials || typeof credentials !== 'object') return null;
    const filter = Object.create(null);
    for (const [key, value] of Object.entries(credentials)) {
      if (isSecretField(key, this.passwordField) || !isSafeFieldName(key) || value === undefined || !isScalar(value)) continue;
      filter[key] = value;
    }
    appendTenant(filter, this.tenantField, context);
    if (Object.keys(filter).length === 0) return null;
    const doc = await this._col().findOne(filter, operationOptions(context));
    return normalizeUser(doc, this.idField);
  }

  async validateCredentials(user, credentials, context = {}) {
    if (!user || !credentials || typeof credentials !== 'object') return false;
    const plain = credentials.password ?? credentials.passphrase ?? credentials[this.passwordField];
    if (typeof plain !== 'string' || !plain) return false;
    const hashed = user[this.passwordField] ?? user.password_hash ?? user.password;
    if (typeof hashed !== 'string' || !hashed) return false;
    const ok = await verifyHash(this.hasher, plain, hashed, context);
    if (ok && context.rehash !== false) await this.rehashPasswordIfNeeded(user, plain, context);
    return ok;
  }

  async rehashPasswordIfNeeded(user, plainPassword, context = {}) {
    const stored = user?.[this.passwordField] ?? user?.password_hash ?? user?.password;
    if (!stored || typeof this.hasher.needsRehash !== 'function') return false;
    let needed = false;
    try { needed = await this.hasher.needsRehash(stored); } catch { return false; }
    if (!needed) return false;
    const next = await hashValue(this.hasher, plainPassword, context);
    await this.updatePasswordHash(user, next, context);
    return true;
  }

  async updateUser(user, changes = {}, context = {}) {
    const identifier = this._identifier(user);
    if (identifier == null) return null;
    const safe = Object.create(null);
    for (const [key, value] of Object.entries(changes || {})) {
      if (!isSafeFieldName(key) || key === this.idField) continue;
      safe[key] = value;
    }
    if (!Object.keys(safe).length) return normalizeUser(user, this.idField);
    safe.updated_at ??= new Date();
    const filter = { [this.idField]: await this._normalizeId(identifier) };
    appendTenant(filter, this.tenantField, context);
    const col = this._col();
    if (typeof col.findOneAndUpdate === 'function') {
      const result = await col.findOneAndUpdate(filter, { $set: safe }, { ...operationOptions(context), returnDocument: 'after' });
      return normalizeUser(result?.value || result, this.idField);
    }
    await col.updateOne(filter, { $set: safe }, operationOptions(context));
    Object.assign(user, safe);
    return normalizeUser(user, this.idField);
  }

  async updatePasswordHash(user, hash, context = {}) { return await this.updateUser(user, { [context.passwordField || this.passwordField]: hash }, context); }

  async rotateSecurityStamp(user, context = {}) {
    const stamp = context.stamp || await generateToken(this.hasher, 24);
    await this.updateUser(user, { [context.securityStampField || this.securityStampField]: stamp }, context);
    return stamp;
  }

  async updateToken(user, token, options = {}) {
    const type = options.type || 'api';
    const field = options.field || (type === 'remember' ? this.rememberTokenField : this.apiTokenHashField);
    const value = type === 'remember' ? String(token ?? '') : this.hasher.tokenHash(String(token ?? ''), { method: this.options.tokenHash });
    return await this.updateUser(user, { [field]: value }, options);
  }

  async health() {
    try { await this._col().findOne({ [this.idField]: '__rawnode_auth_health__' }); return { ok: true, provider: 'mongo', collection: this.collection, persistent: true, capabilities: this.capabilities() }; }
    catch (error) { return { ok: false, provider: 'mongo', collection: this.collection, persistent: true, error: { code: error.code || null, message: error.message } }; }
  }
}

function appendTenant(filter, field, context) { if (field && context?.tenantId != null) filter[field] = context.tenantId; }
function operationOptions(context) { return context?.signal ? { signal: context.signal } : {}; }
function isSafeFieldName(name) { return typeof name === 'string' && name.length > 0 && !name.includes('.') && !name.startsWith('$') && !BLOCKED_FIELDS.has(name); }
function isSecretField(name, passwordField) { return name === passwordField || /^(password|password_confirmation|passphrase|secret)$/i.test(name); }
function isScalar(value) { return value === null || ['string', 'number', 'boolean'].includes(typeof value); }
async function maybeObjectId(value, enabled, provider) {
  if (!enabled) return value;
  let ObjectId = provider.ObjectId;
  if (!ObjectId) {
    provider._objectIdPromise ||= import('#rawmongo')
      .then((module) => module.ObjectId || module.default?.ObjectId || null)
      .catch(() => null);
    ObjectId = await provider._objectIdPromise;
    if (ObjectId) provider.ObjectId = ObjectId;
  }
  if (!ObjectId || value instanceof ObjectId) return value;
  if (typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value)) {
    try { return new ObjectId(value); } catch {}
  }
  return value;
}
function normalizeUser(doc, idField) { if (!doc) return null; if (doc.id !== undefined) return doc; const value = idField === '_id' ? doc._id : doc[idField]; return value == null ? doc : { ...doc, id: String(value) }; }
async function verifyHash(hasher, plain, stored, context) { if (typeof hasher.verify === 'function') return await hasher.verify(plain, stored, context); if (typeof hasher.check === 'function') return await hasher.check(plain, stored, context); throw new TypeError('Hash service does not expose verify() or check().'); }
async function hashValue(hasher, plain, context) { if (typeof hasher.hash === 'function') return await hasher.hash(plain, context); if (typeof hasher.make === 'function') return await hasher.make(plain, context); throw new TypeError('Hash service does not expose hash() or make().'); }
async function generateToken(hasher, bytes) { return typeof hasher.generateToken === 'function' ? await hasher.generateToken(bytes, 'base64url') : createHash('sha256').update(`${Date.now()}:${Math.random()}`).digest('base64url'); }
async function sha256Hex(input) { const value = String(input ?? ''); if (subtle && encoder) return Buffer.from(new Uint8Array(await subtle.digest('SHA-256', encoder.encode(value)))).toString('hex'); return createHash('sha256').update(value).digest('hex'); }
export default MongoUserProvider;
