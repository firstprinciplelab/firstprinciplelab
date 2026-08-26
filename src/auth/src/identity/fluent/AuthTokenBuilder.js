'use strict';

export class AuthTokenBuilder {
  constructor(auth, user) {
    if (!auth) throw new TypeError('AuthTokenBuilder requires an AuthManager.');
    this.auth = auth;
    this.user = user;
    this.options = { name: 'token', type: 'api', abilities: ['*'], metadata: {} };
  }
  named(name) { this.options.name = String(name); return this; }
  type(type) { this.options.type = String(type); return this; }
  abilities(...abilities) { this.options.abilities = abilities.flat().map(String); return this; }
  scopes(...scopes) { return this.abilities(...scopes); }
  expiresAt(value) { this.options.expiresAt = value; return this; }
  expiresIn(value) { this.options.ttl = value; return this; }
  tenant(value) { this.options.tenantId = value; return this; }
  team(value) { this.options.teamId = value; return this; }
  device(value) { this.options.deviceId = value; return this; }
  audience(value) { this.options.audience = value; return this; }
  origin(...origins) { this.options.allowedOrigins = origins.flat().map(String); return this; }
  network(...ranges) { this.options.allowedNetworks = ranges.flat().map(String); return this; }
  uses(maximum) { this.options.maxUses = Number(maximum); return this; }
  meta(key, value) { if (typeof key === 'object') Object.assign(this.options.metadata, key); else this.options.metadata[key] = value; return this; }
  refreshable(value = true) { this.options.refreshable = value !== false; return this; }
  async create() { return await this.auth.createToken(this.user, this.options); }
}
export default AuthTokenBuilder;
