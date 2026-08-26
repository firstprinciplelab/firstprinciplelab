// app/Services/Mail/MailSupport.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import crypto from 'node:crypto';
import { ObjectId } from '#rawmongo';

export function stringValue(value, fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return String(value);
  try { if (typeof value.toHexString === 'function') return value.toHexString(); } catch {}
  try { if (typeof value.$oid === 'string') return value.$oid; } catch {}
  try { if (typeof value.oid === 'string') return value.oid; } catch {}
  try {
    const text = value.toString?.();
    if (text && text !== '[object Object]') return text;
  } catch {}
  return fallback;
}

export function clean(value, max = 0) {
  const result = stringValue(value, '').trim();
  return max > 0 ? result.slice(0, max) : result;
}

export function lower(value, max = 0) {
  return clean(value, max).toLowerCase();
}

export function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const result = model.get(key);
    return result === undefined ? fallback : result;
  }
  return model[key] === undefined ? fallback : model[key];
}

export function idOf(input) {
  if (input === undefined || input === null) return '';

  if (
    typeof input === 'string' ||
    typeof input === 'number' ||
    typeof input === 'bigint'
  ) {
    return stringValue(input, '');
  }

  // BSON ObjectId exposes an internal `.id` byte buffer. Resolve the ObjectId
  // itself before ever reading `.id`, otherwise the mailbox join key becomes
  // binary text instead of the canonical 24-character hex value.
  try {
    if (typeof input?.toHexString === 'function') {
      return input.toHexString();
    }
  } catch {}

  try {
    if (typeof input?.$oid === 'string') return input.$oid;
  } catch {}

  try {
    if (typeof input?.oid === 'string') return input.oid;
  } catch {}

  if (typeof input?.get === 'function') {
    const modelId = input.get('_id');
    if (modelId !== undefined && modelId !== null) {
      return stringValue(modelId, '');
    }

    const legacyId = input.get('id');
    if (legacyId !== undefined && legacyId !== null) {
      return stringValue(legacyId, '');
    }
  }

  if (typeof input === 'object') {
    if (input._id !== undefined && input._id !== null) {
      return stringValue(input._id, '');
    }

    if (input.id !== undefined && input.id !== null) {
      return stringValue(input.id, '');
    }
  }

  return stringValue(input, '');
}

export function objectId(valueToConvert) {
  if (!valueToConvert) return null;
  if (valueToConvert?._bsontype === 'ObjectId') return valueToConvert;
  const text = stringValue(valueToConvert, '');
  return ObjectId.isValid(text) ? new ObjectId(text) : null;
}

export function arr(valueToConvert) {
  if (valueToConvert === undefined || valueToConvert === null || valueToConvert === '') return [];
  if (Array.isArray(valueToConvert)) return valueToConvert;
  return [valueToConvert];
}

export function bool(valueToConvert, fallback = false) {
  if (valueToConvert === true || valueToConvert === false) return valueToConvert;
  const normalized = lower(valueToConvert);
  if (['1', 'true', 'yes', 'on', 'checked'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'unchecked'].includes(normalized)) return false;
  return fallback;
}

export function number(valueToConvert, fallback = 0) {
  const result = Number(valueToConvert);
  return Number.isFinite(result) ? result : fallback;
}

export function normalizeEmail(valueToConvert) {
  const result = lower(valueToConvert, 320);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result) ? result : '';
}

export function parseAddress(input) {
  if (!input) return null;
  if (typeof input === 'object' && !Array.isArray(input)) {
    const address = normalizeEmail(input.address || input.email);
    if (!address) return null;
    return {
      address,
      name: clean(input.name || input.display_name, 180),
      user_id: clean(input.user_id || input.userId, 100),
    };
  }

  const text = clean(input, 500);
  const angle = /^(.*?)\s*<([^>]+)>$/.exec(text);
  if (angle) {
    const address = normalizeEmail(angle[2]);
    if (!address) return null;
    return { address, name: clean(angle[1].replace(/^['"]|['"]$/g, ''), 180), user_id: '' };
  }

  const address = normalizeEmail(text);
  return address ? { address, name: '', user_id: '' } : null;
}

export function parseAddressList(input) {
  const source = Array.isArray(input)
    ? input
    : String(input || '').split(/[;,\n]+/);

  const seen = new Set();
  const out = [];
  for (const item of source) {
    const parsed = parseAddress(item);
    if (!parsed || seen.has(parsed.address)) continue;
    seen.add(parsed.address);
    out.push(parsed);
  }
  return out;
}

export function normalizeSubject(valueToConvert) {
  return clean(valueToConvert, 500)
    .replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function stripHtml(valueToConvert) {
  return String(valueToConvert || '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeHtml(valueToConvert) {
  let html = String(valueToConvert || '');
  html = html
    .replace(/<!--([\s\S]*?)-->/g, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|option|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|option|meta|link|base)\b[^>]*\/?\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(src|href)\s*=\s*(["'])\s*(javascript:|vbscript:|data:text\/html)[\s\S]*?\2/gi, ' $1="#"')
    .replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, '');
  return html.slice(0, 4_000_000);
}

export function snippetFrom({ text = '', html = '' } = {}, max = 180) {
  return clean(text || stripHtml(html), max).replace(/\s+/g, ' ');
}

export function randomToken(prefix = '') {
  return `${prefix}${crypto.randomBytes(18).toString('base64url')}`;
}

export function idempotencyKey(parts = []) {
  return crypto.createHash('sha256').update(arr(parts).map((item) => stringValue(item, '')).join('|')).digest('hex');
}

export function currentUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

export function currentUserId(req) {
  const user = currentUser(req);
  return clean(value(user, '_id', value(user, 'id', req?.session?.user_id || req?.session?.get?.('user_id') || '')), 100);
}

export function currentUserRole(req) {
  const user = currentUser(req);
  return lower(value(user, 'role', ''));
}

export function currentUserName(req) {
  const user = currentUser(req);
  return clean(value(user, 'name', value(user, 'fullName', value(user, 'email', ''))), 180);
}

export function requestHeader(req, name, fallback = '') {
  const lowerName = String(name || '').toLowerCase();
  return req?.header?.(lowerName) || req?.header?.(name) || req?.headers?.[lowerName] || fallback;
}

export function requestMeta(req) {
  return {
    request_id: clean(req?.requestId || req?.id || requestHeader(req, 'x-request-id'), 200),
    ip: clean(String(requestHeader(req, 'x-forwarded-for') || '').split(',')[0] || req?.ip || req?.socket?.remoteAddress, 100),
    user_agent: clean(requestHeader(req, 'user-agent'), 500),
  };
}

export function httpError(status, message, code = 'MAIL_ERROR', details = undefined) {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

export function responseStatus(error, fallback = 500) {
  const status = Number(error?.status || error?.statusCode);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: idOf(user),
    name: clean(value(user, 'name', value(user, 'fullName', '')), 180),
    email: normalizeEmail(value(user, 'email', '')),
    role: lower(value(user, 'role', '')),
    avatar: clean(value(user, 'avatar', ''), 500),
  };
}

export function isAdmin(userOrReq) {
  const role = userOrReq?.user || userOrReq?.authUser ? currentUserRole(userOrReq) : lower(value(userOrReq, 'role', ''));
  return ['admin', 'super-admin'].includes(role);
}

export function formatAddress(address) {
  const item = parseAddress(address);
  if (!item) return '';
  return item.name ? `${item.name} <${item.address}>` : item.address;
}

export function safePayload(valueToSanitize, depth = 0) {
  if (depth > 5) return '[max-depth]';
  if (valueToSanitize === null || valueToSanitize === undefined) return valueToSanitize;
  if (typeof valueToSanitize === 'string') return valueToSanitize.slice(0, 2000);
  if (typeof valueToSanitize === 'number' || typeof valueToSanitize === 'boolean') return valueToSanitize;
  if (Array.isArray(valueToSanitize)) return valueToSanitize.slice(0, 100).map((item) => safePayload(item, depth + 1));
  if (typeof valueToSanitize === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(valueToSanitize)) {
      if (/api.?key|password|secret|authorization|cookie|token/i.test(key)) continue;
      out[key] = safePayload(item, depth + 1);
    }
    return out;
  }
  return String(valueToSanitize);
}