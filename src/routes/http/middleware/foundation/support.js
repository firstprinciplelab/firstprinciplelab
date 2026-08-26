'use strict';

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function rawRequestOf(request) {
  return request?.raw || request;
}

export function rawResponseOf(response) {
  return response?.raw || response;
}

export function requestMethod(request) {
  return String(rawRequestOf(request)?.method || request?.method || 'GET').toUpperCase();
}

export function requestUrl(request) {
  return String(rawRequestOf(request)?.url || request?.url || '/');
}

export function requestPath(request) {
  const value = request?.path || rawRequestOf(request)?.path || requestUrl(request);
  try { return new URL(value, 'http://rawnode.local').pathname || '/'; }
  catch { return String(value || '/').split('?', 1)[0] || '/'; }
}

export function requestHeader(request, name, fallback = undefined) {
  const key = String(name || '').toLowerCase();
  if (!key) return fallback;
  try {
    if (typeof request?.header === 'function') {
      const value = request.header(key);
      if (value !== undefined && value !== null) return value;
    }
  } catch {}
  const headers = request?.headers || rawRequestOf(request)?.headers || {};
  const value = headers[key] ?? headers[name];
  return value === undefined ? fallback : value;
}

export function setResponseHeader(response, name, value) {
  try {
    if (typeof response?.set === 'function') { response.set(name, value); return true; }
    if (typeof response?.header === 'function') { response.header(name, value); return true; }
    const raw = rawResponseOf(response);
    if (typeof raw?.setHeader === 'function') { raw.setHeader(name, value); return true; }
  } catch {}
  return false;
}

export function responseStatus(response, status) {
  const code = Math.max(100, Math.min(599, Number(status) || 500));
  try {
    if (typeof response?.status === 'function') return response.status(code);
    const raw = rawResponseOf(response);
    if (raw) raw.statusCode = code;
  } catch {}
  return response;
}

export function responseStatusCode(response) {
  const raw = rawResponseOf(response);
  return Number(response?.statusCode || raw?.statusCode || 200);
}

export function responseEnded(response) {
  const raw = rawResponseOf(response);
  return !!(raw?.writableEnded || raw?.finished || response?.writableEnded || response?.finished);
}

export function sendJson(response, status, payload) {
  const target = responseStatus(response, status);
  try {
    if (typeof target?.json === 'function') return target.json(payload);
    if (typeof response?.json === 'function') return response.json(payload);
  } catch {}
  const raw = rawResponseOf(response);
  if (!raw) return undefined;
  try {
    if (!raw.headersSent) raw.setHeader?.('content-type', 'application/json; charset=utf-8');
    return raw.end(JSON.stringify(payload));
  } catch { return undefined; }
}

export function sendText(response, status, message) {
  const target = responseStatus(response, status);
  try {
    if (typeof target?.type === 'function' && typeof target?.send === 'function') {
      return target.type('text/plain').send(String(message));
    }
    if (typeof target?.send === 'function') return target.send(String(message));
  } catch {}
  const raw = rawResponseOf(response);
  if (!raw) return undefined;
  try {
    if (!raw.headersSent) raw.setHeader?.('content-type', 'text/plain; charset=utf-8');
    return raw.end(String(message));
  } catch { return undefined; }
}

export function parseInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

export function parseDuration(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const source = String(value ?? '').trim().toLowerCase();
  if (!source) return Math.max(0, Number(fallback) || 0);
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/.exec(source);
  if (!match) return Math.max(0, Number(fallback) || 0);
  const unit = match[2] || 'ms';
  const scale = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1_000 : 1;
  return Math.max(0, Math.trunc(Number(match[1]) * scale));
}

export function normalizeName(value) {
  return String(value || '').trim();
}

export function normalizeAlias(value) {
  return normalizeName(value).replace(/^middleware\./, '');
}

export function parseMiddlewareReference(value) {
  if (typeof value !== 'string') return Object.freeze({ exact: value, name: value, parameters: Object.freeze([]) });
  const exact = value.trim();
  const colon = exact.indexOf(':');
  if (colon < 0) return Object.freeze({ exact, name: exact, parameters: Object.freeze([]) });
  const name = exact.slice(0, colon).trim();
  const parameters = exact.slice(colon + 1).split(',').map((entry) => entry.trim()).filter(Boolean);
  return Object.freeze({ exact, name, parameters: Object.freeze(parameters) });
}

export function middlewareName(value) {
  if (typeof value === 'string') return value;
  return value?.displayName || value?.name || value?.constructor?.name || 'anonymous';
}

export function markMiddlewareFactory(factory) {
  if (typeof factory !== 'function') throw new TypeError('Middleware factory must be a function.');
  Object.defineProperty(factory, 'middlewareFactory', { value: true, configurable: false, enumerable: false, writable: false });
  return factory;
}

export function normalizeMiddleware(value) {
  if (!value) return null;
  if (typeof value === 'function') return value;
  if (typeof value.handle === 'function') return (request, response, next) => value.handle(request, response, next);
  return null;
}

export function stableStringify(value, depth = 0, seen = new WeakSet()) {
  if (depth > 20) return '"[MaxDepth]"';
  if (value === null) return 'null';
  if (value === undefined) return '"[Undefined]"';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'bigint') return JSON.stringify(String(value));
  if (typeof value !== 'object') return JSON.stringify(String(value));
  if (seen.has(value)) return '"[Circular]"';
  seen.add(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry, depth + 1, seen)).join(',')}]`;
  const entries = [];
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key)) continue;
    entries.push(`${JSON.stringify(key)}:${stableStringify(value[key], depth + 1, seen)}`);
  }
  return `{${entries.join(',')}}`;
}

export function hashValue(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : stableStringify(value)).digest('hex');
}

export function requestFingerprint(request) {
  return hashValue({
    method: requestMethod(request),
    path: requestPath(request),
    query: request?.query || null,
    body: request?.body ?? null,
  });
}

export function requestId(request) {
  return String(
    request?.id
      || request?.requestId
      || requestHeader(request, 'x-request-id', '')
      || randomUUID(),
  ).slice(0, 160);
}

export function nowMs() {
  return performance.now();
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export function configGet(app, key, fallback = undefined) {
  const config = safeResolve(app, 'config', null);
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  const parts = String(key || '').split('.').filter(Boolean);
  let cursor = config;
  for (const part of parts) {
    if (!cursor || typeof cursor !== 'object') return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

export function safeUser(request) {
  return request?.user || request?.auth?.user?.() || null;
}

export function hasRole(user, allowed = []) {
  if (!user) return false;
  const roles = new Set([
    user.role,
    ...(Array.isArray(user.roles) ? user.roles : []),
  ].filter(Boolean).map((entry) => String(entry).toLowerCase()));
  return allowed.some((entry) => roles.has(String(entry).toLowerCase()));
}

export function safeEqual(left, right) {
  const a = Buffer.from(String(left ?? ''), 'utf8');
  const b = Buffer.from(String(right ?? ''), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function onResponseFinished(response, callback) {
  const raw = rawResponseOf(response);
  if (!raw || typeof raw.once !== 'function') return () => {};
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    cleanup();
    callback();
  };
  const cleanup = () => {
    raw.removeListener?.('finish', finish);
    raw.removeListener?.('close', finish);
  };
  raw.once('finish', finish);
  raw.once('close', finish);
  return cleanup;
}

export function sanitizeRecord(value, depth = 0, seen = new WeakSet()) {
  if (depth > 8) return '[MaxDepth]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 2048 ? `${value.slice(0, 2048)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 128).map((entry) => sanitizeRecord(entry, depth + 1, seen));
  const out = Object.create(null);
  const sensitive = /authorization|cookie|password|secret|token|credential|private|key/i;
  for (const [key, child] of Object.entries(value).slice(0, 128)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = sensitive.test(key) ? '[REDACTED]' : sanitizeRecord(child, depth + 1, seen);
  }
  return out;
}
