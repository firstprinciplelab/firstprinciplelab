'use strict';

/**
 * User-provider contract. Existing required methods are unchanged; additive
 * lifecycle methods have safe defaults so custom v1 providers keep working.
 */
export class UserProvider {
  constructor() {
    if (this.constructor === UserProvider) throw new Error("Abstract class 'UserProvider' cannot be instantiated directly.");
  }
  async retrieveById(_identifier, _context = {}) { throw new Error("Method 'retrieveById' must be implemented."); }
  async retrieveByToken(_identifier, _token, _type = 'api', _context = {}) { throw new Error("Method 'retrieveByToken' must be implemented."); }
  async updateRememberToken(_user, _token, _context = {}) { throw new Error("Method 'updateRememberToken' must be implemented."); }
  async updateToken(user, token, { type = 'remember', ...context } = {}) {
    if (type === 'remember') return this.updateRememberToken(user, token, context);
    throw new Error("Method 'updateToken' must be implemented for type='api'.");
  }
  async retrieveByCredentials(_credentials, _context = {}) { throw new Error("Method 'retrieveByCredentials' must be implemented."); }
  async validateCredentials(_user, _credentials, _context = {}) { throw new Error("Method 'validateCredentials' must be implemented."); }
  async rehashPasswordIfNeeded(_user, _plainPassword, _context = {}) { return false; }

  async updateUser(user, changes = {}, _context = {}) { Object.assign(user, changes); return user; }
  async updatePasswordHash(user, hash, context = {}) {
    const field = context.passwordField || this.passwordField || this.options?.passwordField || 'password_hash';
    return await this.updateUser(user, { [field]: hash }, context);
  }
  async rotateSecurityStamp(user, context = {}) {
    const field = context.securityStampField || this.securityStampField || this.options?.securityStampField || 'security_stamp';
    const stamp = context.stamp || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    await this.updateUser(user, { [field]: stamp }, context);
    return stamp;
  }
  getSecurityStamp(user, context = {}) { const field = context.securityStampField || this.securityStampField || this.options?.securityStampField || 'security_stamp'; return user?.[field] ?? user?.securityStamp ?? null; }
  capabilities() {
    return Object.freeze({
      retrieveById: this.retrieveById !== UserProvider.prototype.retrieveById,
      retrieveByToken: this.retrieveByToken !== UserProvider.prototype.retrieveByToken,
      retrieveByCredentials: this.retrieveByCredentials !== UserProvider.prototype.retrieveByCredentials,
      validateCredentials: this.validateCredentials !== UserProvider.prototype.validateCredentials,
      updateUser: this.updateUser !== UserProvider.prototype.updateUser,
      updatePasswordHash: this.updatePasswordHash !== UserProvider.prototype.updatePasswordHash,
      rotateSecurityStamp: this.rotateSecurityStamp !== UserProvider.prototype.rotateSecurityStamp,
    });
  }
  async health() { return { ok: true, provider: this.constructor.name, capabilities: this.capabilities() }; }
  async close() {}
}
export default UserProvider;
