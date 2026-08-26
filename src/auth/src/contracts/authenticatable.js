'use strict';

const DEFAULT_HIDDEN = new Set([
  'password', 'password_hash', 'password_confirmation', 'remember_token', 'rememberToken',
  'api_token', 'api_token_hash', 'apiTokenHash', 'token_hash',
  'access_token', 'refresh_token', 'email_verification_token_hash',
  'password_reset_token_hash', 'password_reset_token',
  'mfa_secret', 'totp_secret', 'two_factor_secret', 'recovery_codes',
  'security_stamp', 'private_key', 'credentials', 'authorization', 'cookie',
  '__provider', '__meta',
]);
const SECRETISH = /password|passwd|pwd|secret|token|cookie|authorization|credential|private[_-]?key|pepper|mfa|totp|recovery|security[_-]?stamp/i;
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function authId(user) {
  if (!user) return null;
  if (typeof user.getAuthIdentifier === 'function') return user.getAuthIdentifier();
  if (typeof user.get === 'function') {
    try {
      const value = user.get('_id') ?? user.get('id');
      if (value != null) return value;
    } catch {}
  }
  return user.id ?? user._id ?? user.uuid ?? user.sub ?? null;
}

export function authPassword(user, field = 'password') {
  if (!user) return null;
  if (typeof user.getAuthPassword === 'function') return user.getAuthPassword();
  if (typeof user.get === 'function') {
    try {
      const value = user.get(field) ?? user.get('password_hash') ?? user.get('password');
      if (value != null) return value;
    } catch {}
  }
  return user[field] ?? user.password_hash ?? user.password ?? null;
}

export function safeUser(user, options = {}) {
  if (!user) return null;
  if (typeof user.toAuthJSON === 'function' && options.skipAuthJson !== true) {
    try {
      const value = user.toAuthJSON({ ...options, skipAuthJson: true });
      if (value && value !== user) return sanitizeRecord(value, options);
    } catch {}
  }

  let source = user;
  if (typeof user.toJSON === 'function') {
    try {
      const value = user.toJSON();
      if (value && typeof value === 'object') source = value;
    } catch {}
  }

  if (source === user && user._doc && typeof user._doc === 'object') source = user._doc;
  return sanitizeRecord(source, options, user);
}

function sanitizeRecord(source, options = {}, original = source) {
  const hidden = new Set([...(options.hidden || []), ...DEFAULT_HIDDEN]);
  const limits = Object.freeze({
    maxDepth: integer(options.maxDepth, 8, 1, 64),
    maxKeys: integer(options.maxKeys, 2_048, 1, 100_000),
    maxArrayItems: integer(options.maxArrayItems, 1_000, 1, 100_000),
    maxStringBytes: integer(options.maxStringBytes, 64 * 1024, 1, 4 * 1024 * 1024),
    maxTotalBytes: integer(options.maxTotalBytes, 256 * 1024, 1, 16 * 1024 * 1024),
  });
  const state = { keys: 0, bytes: 0, seen: new WeakSet(), truncated: false };
  const out = sanitizeValue(source, 0, hidden, limits, state);
  const record = out && typeof out === 'object' && !Array.isArray(out) ? out : Object.create(null);
  const id = authId(original);
  if (id != null && record.id == null) record.id = String(id);
  if (options.includeTruncationMarker === true && state.truncated) record.__truncated = true;
  return options.freeze === true ? deepFreeze(record) : record;
}

function sanitizeValue(value, depth, hidden, limits, state) {
  if (state.bytes >= limits.maxTotalBytes) {
    state.truncated = true;
    return '[truncated]';
  }
  if (value == null) return value;
  if (typeof value === 'string') return boundedString(value, limits, state);
  if (typeof value === 'boolean') { state.bytes += 1; return value; }
  if (typeof value === 'number') { state.bytes += 8; return Number.isFinite(value) ? value : null; }
  if (typeof value === 'bigint') return boundedString(String(value), limits, state);
  if (value instanceof Date) return boundedString(Number.isFinite(value.getTime()) ? value.toISOString() : '', limits, state);
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (depth >= limits.maxDepth) { state.truncated = true; return '[truncated]'; }
  if (typeof value !== 'object') return boundedString(String(value), limits, state);
  if (state.seen.has(value)) return '[circular]';
  state.seen.add(value);

  if (Array.isArray(value)) {
    const output = [];
    const length = Math.min(value.length, limits.maxArrayItems);
    if (value.length > length) state.truncated = true;
    for (let index = 0; index < length; index++) {
      const child = sanitizeValue(value[index], depth + 1, hidden, limits, state);
      if (child !== undefined) output.push(child);
      if (state.bytes >= limits.maxTotalBytes) break;
    }
    return output;
  }

  const output = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    if (state.keys >= limits.maxKeys || state.bytes >= limits.maxTotalBytes) {
      state.truncated = true;
      break;
    }
    state.keys++;
    if (BLOCKED_KEYS.has(key) || hidden.has(key) || SECRETISH.test(key)) continue;
    if (key.startsWith('_') && key !== '_id') continue;
    state.bytes += Buffer.byteLength(key, 'utf8');
    const sanitized = sanitizeValue(child, depth + 1, hidden, limits, state);
    if (sanitized === undefined) continue;
    if (key === '_id') {
      if (output.id == null) output.id = child == null ? null : boundedString(String(child), limits, state);
      continue;
    }
    output[key] = sanitized;
  }
  return output;
}

function boundedString(value, limits, state) {
  const text = String(value);
  const bytes = Buffer.byteLength(text, 'utf8');
  const remaining = Math.max(0, limits.maxTotalBytes - state.bytes);
  const allowed = Math.min(limits.maxStringBytes, remaining);
  if (bytes <= allowed) {
    state.bytes += bytes;
    return text;
  }
  state.truncated = true;
  if (allowed <= 0) return '[truncated]';
  const suffix = '…';
  const suffixBytes = Buffer.byteLength(suffix, 'utf8');
  const target = Math.max(0, allowed - suffixBytes);
  let output = '';
  let used = 0;
  for (const character of text) {
    const size = Buffer.byteLength(character, 'utf8');
    if (used + size > target) break;
    output += character;
    used += size;
  }
  const result = output + suffix;
  state.bytes += Buffer.byteLength(result, 'utf8');
  return result;
}

function integer(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export class Authenticatable {
  getAuthIdentifier() { return this.id ?? this._id ?? null; }
  getAuthPassword() { return this.password_hash ?? this.password ?? null; }
  getRememberToken() { return this.remember_token ?? null; }
  setRememberToken(token) { this.remember_token = token; return this; }
  getAuthPasswordName() { return 'password'; }
  toAuthJSON(options = {}) { return safeUser(this, { ...options, skipAuthJson: true }); }
}


