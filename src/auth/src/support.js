'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { authId } from './contracts/authenticatable.js';

export function nowMs() { return Date.now(); }

export function randomId(prefix = 'rn') {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`;
}

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const s = String(value).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/);
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : unit === 'd' ? 86_400_000 : 604_800_000;
  return Math.max(0, Math.trunc(n * mult));
}

export function toDate(value) {
  if (value == null || value === false) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function futureDate(ttl) {
  const ms = parseDurationMs(ttl, 0);
  return ms > 0 ? new Date(Date.now() + ms) : null;
}

export function sha256(value, encoding = 'hex') {
  return createHash('sha256').update(String(value ?? '')).digest(encoding);
}

export function ipOf(req) {
  const xf = req?.headers?.['x-forwarded-for'];
  if (typeof xf === 'string' && xf) return xf.split(',')[0].trim();
  return req?.socket?.remoteAddress || req?.ip || null;
}

export function userAgentOf(req) {
  return req?.headers?.['user-agent'] || null;
}

export function safeFingerprint(req) {
  const ip = ipOf(req) || '';
  const ua = userAgentOf(req) || '';
  return sha256(`${ip}\n${ua}`);
}

export function normalizeAbilities(value) {
  if (value == null) return ['*'];
  if (value === '*') return ['*'];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return arr.map((x) => String(x).trim()).filter(Boolean);
}

export function abilityAllows(granted, required) {
  const g = normalizeAbilities(granted);
  const r = normalizeAbilities(required);
  if (g.includes('*')) return true;
  return r.every((ability) => g.includes(ability));
}

export function getRequestId(req) {
  return req?.id || req?.requestId || req?.headers?.['x-request-id'] || null;
}

export function safeAuthPayload({ user = null, guard = null, provider = null, req = null, reason = null, extra = null } = {}) {
  const id = authId(user);
  return {
    userId: id == null ? null : String(id),
    guard,
    provider,
    reason,
    requestId: getRequestId(req),
    ipHash: ipOf(req) ? sha256(ipOf(req)) : null,
    userAgentHash: userAgentOf(req) ? sha256(userAgentOf(req)) : null,
    ...(extra && typeof extra === 'object' ? extra : {}),
  };
}

export function readCookie(cookieHeader, name) {
  if (!name || typeof cookieHeader !== 'string') return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    const raw = part.slice(idx + 1).trim();
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return null;
}

export function serializeCookie(name, value, options = {}) {
  const chunks = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge != null) chunks.push(`Max-Age=${Math.max(0, Math.trunc(Number(options.maxAge)))}`);
  if (options.expires) chunks.push(`Expires=${new Date(options.expires).toUTCString()}`);
  chunks.push(`Path=${options.path || '/'}`);
  if (options.domain) chunks.push(`Domain=${options.domain}`);
  if (options.httpOnly !== false) chunks.push('HttpOnly');
  if (options.secure === true) chunks.push('Secure');
  const sameSite = options.sameSite || 'Lax';
  if (sameSite) chunks.push(`SameSite=${sameSite}`);
  return chunks.join('; ');
}

export function appendSetCookie(res, cookie) {
  if (!res || !cookie) return;
  if (typeof res.cookie === 'function') return res.cookie(cookie);
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : null;
  const next = existing ? (Array.isArray(existing) ? [...existing, cookie] : [existing, cookie]) : cookie;
  if (typeof res.setHeader === 'function') res.setHeader('Set-Cookie', next);
  else if (typeof res.header === 'function') res.header('Set-Cookie', next);
}


