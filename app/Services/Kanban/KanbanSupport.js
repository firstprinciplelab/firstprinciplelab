// app/Services/Kanban/KanbanSupport.js
'use strict';

import { ObjectId } from '#rawmongo';

export function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const current = model.get(key);
    return current === undefined ? fallback : current;
  }
  return model[key] === undefined ? fallback : model[key];
}

function bytesToHex(bytes) {
  try {
    if (!bytes) return '';
    const view = ArrayBuffer.isView(bytes)
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : null;

    if (!view?.length) return '';
    return Array.from(view, (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

export function idOf(input) {
  if (input === undefined || input === null || input === '') return '';

  if (typeof input === 'string') return input.trim();
  if (typeof input === 'number' || typeof input === 'bigint' || typeof input === 'boolean') {
    return String(input);
  }

  // Detect BSON/RawMongo ObjectId before reading `.id`. ObjectId commonly
  // exposes `.id` as its raw 12-byte buffer; String(buffer) is not the hex id.
  try {
    if (typeof input?.toHexString === 'function') {
      const hex = input.toHexString();
      if (hex) return String(hex);
    }
  } catch {}

  try {
    if (typeof input?.$oid === 'string') return input.$oid;
    if (typeof input?.oid === 'string') return input.oid;
  } catch {}

  try {
    if (input?._bsontype && input?.id) {
      const hex = bytesToHex(input.id);
      if (hex) return hex;
    }
  } catch {}

  try {
    if (typeof input?.get === 'function') {
      const primary = input.get('_id');
      if (primary !== undefined && primary !== null) return idOf(primary);
      const alias = input.get('id');
      if (alias !== undefined && alias !== null) return idOf(alias);
    }
  } catch {}

  if (typeof input === 'object') {
    try {
      if (input._id !== undefined && input._id !== input) return idOf(input._id);
    } catch {}

    try {
      if (input.id !== undefined && input.id !== input) {
        const hex = bytesToHex(input.id);
        return hex || idOf(input.id);
      }
    } catch {}
  }

  try {
    const rendered = String(input);
    return rendered === '[object Object]' ? '' : rendered.trim();
  } catch {
    return '';
  }
}

export function objectId(valueToConvert) {
  const raw = idOf(valueToConvert);
  return ObjectId?.isValid?.(raw) ? new ObjectId(raw) : raw;
}

export function userId(user) {
  return String(value(user, '_id', value(user, 'id', value(user, 'sub', ''))) || '');
}

export function userRole(user) {
  return String(value(user, 'role', '') || '').trim().toLowerCase();
}

export function userDisplay(user) {
  if (!user) return 'Unknown user';
  return String(
    value(user, 'fullName', '')
    || [value(user, 'first_name', ''), value(user, 'last_name', '')].filter(Boolean).join(' ')
    || value(user, 'name', '')
    || value(user, 'email', '')
    || 'User'
  ).trim();
}

export function clean(valueToClean, max = 20_000) {
  return String(valueToClean ?? '').trim().slice(0, max);
}

export function lower(valueToLower, max = 200) {
  return clean(valueToLower, max).toLowerCase();
}

export function array(valueToParse) {
  if (Array.isArray(valueToParse)) {
    return [...new Set(valueToParse.map((item) => clean(item, 200)).filter(Boolean))];
  }
  if (valueToParse == null || valueToParse === '') return [];
  if (typeof valueToParse === 'string') {
    try {
      const parsed = JSON.parse(valueToParse);
      if (Array.isArray(parsed)) return array(parsed);
    } catch {}
    return array(valueToParse.split(','));
  }
  return [];
}

export function bool(valueToParse, fallback = false) {
  if (valueToParse === true || valueToParse === false) return valueToParse;
  if (valueToParse == null || valueToParse === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'checked'].includes(String(valueToParse).toLowerCase());
}

export function number(valueToParse, fallback = 0) {
  const parsed = Number(valueToParse);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function dateOrNull(valueToParse) {
  if (!valueToParse) return null;
  const parsed = new Date(valueToParse);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function requestUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

export function requestApp(req) {
  return req?.app || req?.raw?.app || globalThis.app || null;
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

export function param(req, key) {
  return req?.params?.[key] ?? req?.param?.(key) ?? undefined;
}

export function query(req, key, fallback = undefined) {
  if (req?.query?.[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const current = req.input(key, undefined);
    if (current !== undefined) return current;
  }
  try {
    const parsed = new URL(req?.url || '/', 'http://rawnode.local');
    if (parsed.searchParams.has(key)) return parsed.searchParams.get(key);
  } catch {}
  return fallback;
}

export function bodyValue(body, ...keys) {
  for (const key of keys) if (body && body[key] !== undefined) return body[key];
  return undefined;
}

export function httpError(statusCode, message, code = 'KANBAN_ERROR', details = null) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.status = statusCode;
  error.code = code;
  if (details) error.details = details;
  return error;
}

export function responseStatus(error, fallback = 500) {
  const status = Number(error?.statusCode || error?.status || error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

export function isAdmin(user) {
  return ['admin', 'super-admin'].includes(userRole(user));
}

export function isStaff(user) {
  return ['staff', 'manager', 'admin', 'super-admin'].includes(userRole(user));
}

export async function findById(ModelClass, id) {
  const key = clean(id, 200);
  if (!key) return null;
  try {
    const found = await ModelClass.find(key);
    if (found) return found;
  } catch {}
  try { return await ModelClass.query().where('_id', objectId(key)).first(); }
  catch { return null; }
}

export function safePlain(model) {
  try { return model?.toJSON?.() || model?.toObject?.() || { ...model }; }
  catch { return {}; }
}