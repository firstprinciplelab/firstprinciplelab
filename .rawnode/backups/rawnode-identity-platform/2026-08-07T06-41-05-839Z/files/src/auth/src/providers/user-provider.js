'use strict';

export class UserProvider {
  constructor() {
    if (this.constructor === UserProvider) throw new Error("Abstract class 'UserProvider' cannot be instantiated directly.");
  }
  async retrieveById(_identifier) { throw new Error("Method 'retrieveById' must be implemented."); }
  async retrieveByToken(_identifier, _token, _type = 'api') { throw new Error("Method 'retrieveByToken' must be implemented."); }
  async updateRememberToken(_user, _token) { throw new Error("Method 'updateRememberToken' must be implemented."); }
  async updateToken(user, token, { type = 'remember' } = {}) {
    if (type === 'remember') return this.updateRememberToken(user, token);
    throw new Error("Method 'updateToken' must be implemented for type='api'.");
  }
  async retrieveByCredentials(_credentials) { throw new Error("Method 'retrieveByCredentials' must be implemented."); }
  async validateCredentials(_user, _credentials) { throw new Error("Method 'validateCredentials' must be implemented."); }
  async rehashPasswordIfNeeded(_user, _plainPassword) { return false; }
}
