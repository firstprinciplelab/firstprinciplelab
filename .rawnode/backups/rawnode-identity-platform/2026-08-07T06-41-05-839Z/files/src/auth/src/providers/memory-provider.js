import { UserProvider } from './user-provider.js';

/**
 * Memory User Provider
 * Stores users in a native Map. Ideal for testing or stateless microservices.
 */
export class MemoryUserProvider extends UserProvider {
  /**
   * @param {import('../crypto.js').AuthCrypto} hasher
   * @param {Array<Object>} [users=[]]
   * @param {Object} [options={}]
   */
  constructor(hasher, users = [], options = {}) {
    super();
    this.hasher = hasher;

    this.options = {
      idField: options.idField || 'id',
      passwordField: options.passwordField, // optional override
      rememberTokenField: options.rememberTokenField || 'remember_token',
      apiTokenField: options.apiTokenField || 'api_token_hash',
      tokenHash: options.tokenHash, // optional override (uses hasher default if missing)
    };

    this.users = new Map();
    for (const user of users) {
      const id = user?.[this.options.idField] ?? user?.id;
      if (id == null) continue;
      this.users.set(String(id), user);
    }
  }

  async retrieveById(identifier) {
    return this.users.get(String(identifier)) || null;
  }

  /**
   * Preferred: retrieveByToken(identifier, token, type)
   * Fallback: retrieveByToken(token)
   */
  async retrieveByToken(identifier, token, type = 'api') {
    if (token === undefined) {
      token = identifier;
      identifier = null;
    }

    if (!token) return null;

    if (identifier != null) {
      const user = await this.retrieveById(identifier);
      return this._matchToken(user, token, type) ? user : null;
    }

    // No identifier: scan (fine for memory provider)
    for (const user of this.users.values()) {
      if (this._matchToken(user, token, type)) return user;
    }

    return null;
  }

  _matchToken(user, token, type) {
    if (!user) return false;

    if (type === 'remember') {
      const field = this.options.rememberTokenField;
      return user[field] === token;
    }

    // API token: compare stored hash
    const field = this.options.apiTokenField;
    const storedHash = user[field];
    if (!storedHash) return false;

    const incomingHash = this.hasher.tokenHash(token, { method: this.options.tokenHash });
    return this.hasher.secureCompare(incomingHash, storedHash);
  }

  async updateRememberToken(user, token) {
    return this.updateToken(user, token, { type: 'remember' });
  }

  async updateToken(user, token, { type = 'api', field } = {}) {
    if (!user) return;

    const id = user?.[this.options.idField] ?? user?.id;
    const storedUser = this.users.get(String(id));
    if (!storedUser) return;

    if (type === 'remember') {
      storedUser[field || this.options.rememberTokenField] = token;
    } else {
      const hash = this.hasher.tokenHash(token, { method: this.options.tokenHash });
      storedUser[field || this.options.apiTokenField] = hash;
    }

    this.users.set(String(id), storedUser);
  }

  async retrieveByCredentials(credentials = {}) {
    if (!credentials || typeof credentials !== 'object') return null;

    for (const user of this.users.values()) {
      let matches = true;

      for (const [k, v] of Object.entries(credentials)) {
        if (k === 'password' || k === 'password_confirmation') continue;
        if (user[k] !== v) {
          matches = false;
          break;
        }
      }

      if (matches) return user;
    }

    return null;
  }

  async validateCredentials(user, credentials = {}) {
    const plain = credentials.password;
    if (typeof plain !== 'string') return false;

    const pf = this.options.passwordField;
    const stored =
      (pf && user?.[pf]) ||
      user?.password_hash ||
      user?.password ||
      null;

    if (!stored) return false;
    const ok = await this.hasher.verify(plain, stored);
    if (ok && this.hasher.needsRehash(stored)) {
      const next = await this.hasher.hash(plain);
      const id = user?.[this.options.idField] ?? user?.id;
      const storedUser = this.users.get(String(id));
      if (storedUser) storedUser[this.options.passwordField || 'password'] = next;
    }
    return ok;
  }
}


