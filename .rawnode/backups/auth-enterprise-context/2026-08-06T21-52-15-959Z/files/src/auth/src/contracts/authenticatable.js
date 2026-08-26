'use strict';

const DEFAULT_HIDDEN = new Set([
  'password', 'password_hash', 'remember_token', 'rememberToken',
  'api_token', 'api_token_hash', 'apiTokenHash', 'token_hash',
  'mfa_secret', 'totp_secret', 'two_factor_secret', 'recovery_codes',
  'security_stamp', '__provider', '__meta'
]);

export function authId(user) {
  if (!user) return null;
  if (typeof user.getAuthIdentifier === 'function') return user.getAuthIdentifier();
  return user.id ?? user._id ?? user.uuid ?? null;
}

export function authPassword(user, field = 'password') {
  if (!user) return null;
  if (typeof user.getAuthPassword === 'function') return user.getAuthPassword();
  return user[field] ?? user.password_hash ?? user.password ?? null;
}

export function safeUser(user, options = {}) {
  if (!user) return null;
  if (typeof user.toAuthJSON === 'function') return user.toAuthJSON(options);

  const hidden = new Set([...(options.hidden || []), ...DEFAULT_HIDDEN]);
  const out = {};
  for (const [key, value] of Object.entries(user)) {
    if (hidden.has(key)) continue;
    if (key.startsWith('_') && key !== '_id') continue;
    if (typeof value === 'function' || typeof value === 'symbol') continue;
    if (key === '_id' && out.id === undefined) {
      out.id = String(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

export class Authenticatable {
  getAuthIdentifier() { return this.id ?? this._id ?? null; }
  getAuthPassword() { return this.password_hash ?? this.password ?? null; }
  getRememberToken() { return this.remember_token ?? null; }
  setRememberToken(token) { this.remember_token = token; return this; }
  getAuthPasswordName() { return 'password'; }
  toAuthJSON(options = {}) { return safeUser(this, options); }
}
