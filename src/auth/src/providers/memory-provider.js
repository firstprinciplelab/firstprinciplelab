'use strict';

import { UserProvider } from './user-provider.js';

/** In-memory provider for tests, development, and deterministic fixtures. */
export class MemoryUserProvider extends UserProvider {
  constructor(hasher, users = [], options = {}) {
    super();
    this.hasher = hasher;
    this.options = {
      idField: options.idField || 'id',
      passwordField: options.passwordField || null,
      rememberTokenField: options.rememberTokenField || 'remember_token',
      apiTokenField: options.apiTokenField || options.apiTokenHashField || 'api_token_hash',
      securityStampField: options.securityStampField || 'security_stamp',
      tokenHash: options.tokenHash,
      cloneOnRead: options.cloneOnRead === true,
    };
    this.passwordField = this.options.passwordField;
    this.securityStampField = this.options.securityStampField;
    this.users = new Map();
    for (const user of users || []) {
      const id = user?.[this.options.idField] ?? user?.id ?? user?._id;
      if (id != null) this.users.set(String(id), user);
    }
  }

  async retrieveById(identifier) { return this._read(this.users.get(String(identifier)) || null); }

  async retrieveByToken(identifier, token, type = 'api') {
    if (token === undefined) { token = identifier; identifier = null; }
    if (!token) return null;
    if (identifier != null) {
      const user = this.users.get(String(identifier));
      return this._matchToken(user, token, type) ? this._read(user) : null;
    }
    for (const user of this.users.values()) if (this._matchToken(user, token, type)) return this._read(user);
    return null;
  }

  _matchToken(user, token, type) {
    if (!user) return false;
    if (type === 'remember') return this.hasher.secureCompare(String(user[this.options.rememberTokenField] || ''), String(token));
    const storedHash = user[this.options.apiTokenField];
    if (!storedHash) return false;
    return this.hasher.secureCompare(this.hasher.tokenHash(token, { method: this.options.tokenHash }), storedHash);
  }

  async updateRememberToken(user, token) { return await this.updateToken(user, token, { type: 'remember' }); }

  async updateToken(user, token, { type = 'api', field } = {}) {
    const storedUser = this._stored(user);
    if (!storedUser) return null;
    if (type === 'remember') storedUser[field || this.options.rememberTokenField] = token;
    else storedUser[field || this.options.apiTokenField] = this.hasher.tokenHash(token, { method: this.options.tokenHash });
    return this._read(storedUser);
  }

  async retrieveByCredentials(credentials = {}) {
    if (!credentials || typeof credentials !== 'object') return null;
    for (const user of this.users.values()) {
      let matches = true;
      for (const [key, value] of Object.entries(credentials)) {
        if (/^(password|password_confirmation|passphrase|secret)$/i.test(key)) continue;
        if (user[key] !== value) { matches = false; break; }
      }
      if (matches) return this._read(user);
    }
    return null;
  }

  async validateCredentials(user, credentials = {}) {
    const plain = credentials.password ?? credentials.passphrase;
    if (typeof plain !== 'string') return false;
    const stored = this._passwordHash(user);
    if (!stored) return false;
    const ok = await verifyHash(this.hasher, plain, stored);
    if (ok) await this.rehashPasswordIfNeeded(user, plain);
    return ok;
  }

  async rehashPasswordIfNeeded(user, plainPassword) {
    const stored = this._passwordHash(user);
    if (!stored || typeof this.hasher.needsRehash !== 'function' || !this.hasher.needsRehash(stored)) return false;
    const next = await hashValue(this.hasher, plainPassword);
    await this.updatePasswordHash(user, next);
    return true;
  }

  async updateUser(user, changes = {}) {
    const stored = this._stored(user);
    if (!stored) return null;
    Object.assign(stored, changes);
    return this._read(stored);
  }

  async updatePasswordHash(user, hash, context = {}) {
    const field = context.passwordField || this.options.passwordField || 'password_hash';
    return await this.updateUser(user, { [field]: hash });
  }

  async rotateSecurityStamp(user, context = {}) {
    const field = context.securityStampField || this.options.securityStampField;
    const stamp = context.stamp || await this.hasher.generateToken?.(24, 'base64url') || `${Date.now()}_${Math.random()}`;
    await this.updateUser(user, { [field]: stamp });
    return stamp;
  }

  async add(user) { const id = user?.[this.options.idField] ?? user?.id ?? user?._id; if (id == null) throw new TypeError('Memory user requires an identifier.'); this.users.set(String(id), user); return this._read(user); }
  async remove(identifier) { return this.users.delete(String(identifier)); }
  async all() { return Object.freeze([...this.users.values()].map((user) => this._read(user))); }
  async health() { return { ok: true, provider: 'memory', users: this.users.size, persistent: false, capabilities: this.capabilities() }; }
  async close() { this.users.clear(); }

  _stored(user) { const id = user?.[this.options.idField] ?? user?.id ?? user?._id; return id == null ? null : this.users.get(String(id)) || null; }
  _passwordHash(user) { const field = this.options.passwordField; return (field && user?.[field]) || user?.password_hash || user?.password || null; }
  _read(user) { return !user ? null : this.options.cloneOnRead ? structuredClone(user) : user; }
}

async function verifyHash(hasher, plain, stored) { if (typeof hasher.verify === 'function') return await hasher.verify(plain, stored); if (typeof hasher.check === 'function') return await hasher.check(plain, stored); throw new TypeError('Hash service does not expose verify() or check().'); }
async function hashValue(hasher, plain) { if (typeof hasher.hash === 'function') return await hasher.hash(plain); if (typeof hasher.make === 'function') return await hasher.make(plain); throw new TypeError('Hash service does not expose hash() or make().'); }
export default MemoryUserProvider;
