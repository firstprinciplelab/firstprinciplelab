'use strict';

// src/cache/integration/route-cache.js
// Binary-safe, bounded HTTP response cache. Cache persistence never delays the
// original response and unsafe/private responses are bypassed by default.

import { hashKey, stableStringify } from '../support/key.js';

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade',
]);
const DEFAULT_DENY_HEADERS = new Set([
  ...HOP_BY_HOP,
  'set-cookie', 'set-cookie2', 'www-authenticate', 'proxy-authenticate',
  'x-powered-by', 'server-timing',
]);
const DEFAULT_STATUS_CODES = new Set([200, 203]);

function resolveMaybe(value, context) { return typeof value === 'function' ? value(context) : value; }
function requestHeader(req, name) {
  const normalized = String(name).toLowerCase();
  try { return req?.header?.(normalized) ?? req?.get?.(normalized) ?? req?.headers?.[normalized]; }
  catch { return req?.headers?.[normalized]; }
}
function responseTarget(res) { return res?.raw || res; }
function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value));
}
function toBuffer(value, encoding) {
  if (value == null) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return Buffer.from(value, typeof encoding === 'string' ? encoding : undefined);
  return null;
}
function normalizeList(value, fallback = []) {
  const source = value == null ? fallback : value;
  return Array.from(new Set((Array.isArray(source) ? source : String(source).split(','))
    .map((entry) => String(entry).trim().toLowerCase()).filter(Boolean)));
}
function cacheControl(value) {
  const output = Object.create(null);
  for (const part of String(value || '').split(',')) {
    const [name, raw] = part.trim().split('=', 2);
    if (!name) continue;
    output[name.toLowerCase()] = raw == null ? true : raw.replace(/^"|"$/g, '');
  }
  return output;
}
function addVaryHeader(target, value) {
  if (!target?.setHeader) return;
  const previous = target.getHeader?.('vary');
  const values = new Set(String(previous || '').split(',').map((item) => item.trim()).filter(Boolean));
  for (const item of String(value || '').split(',')) if (item.trim()) values.add(item.trim());
  if (values.size) target.setHeader('Vary', Array.from(values).join(', '));
}

function defaultVary(context, vary = []) {
  const output = Object.create(null);
  for (const item of vary || []) {
    if (typeof item === 'function') {
      const result = item(context);
      if (result && typeof result === 'object') Object.assign(output, result);
      continue;
    }
    const key = String(item);
    if (key === 'auth.id') output[key] = context.req?.user?.id ?? context.req?.auth?.id ?? null;
    else if (key === 'query') output[key] = context.req?.query || {};
    else if (key.startsWith('query.')) output[key] = context.req?.query?.[key.slice(6)];
    else if (key.startsWith('headers.')) output[key] = requestHeader(context.req, key.slice(8));
    else if (key === 'params') output[key] = context.req?.params || {};
    else output[key] = context.req?.[key] ?? context[key];
  }
  return output;
}

function normalizedResponseHeaders(target, options) {
  const raw = typeof target?.getHeaders === 'function' ? target.getHeaders() : {};
  const allow = options.headerAllowlist?.length ? new Set(options.headerAllowlist) : null;
  const deny = new Set([...DEFAULT_DENY_HEADERS, ...options.headerDenylist]);
  const output = Object.create(null);
  for (const [name, value] of Object.entries(raw || {})) {
    const key = String(name).toLowerCase();
    if (deny.has(key) || HOP_BY_HOP.has(key)) continue;
    if (allow && !allow.has(key)) continue;
    if (value == null) continue;
    output[key] = value;
  }
  return output;
}

function canReadRequest(req, options) {
  const method = String(req?.method || 'GET').toUpperCase();
  if (!options.methods.has(method)) return false;
  if (requestHeader(req, 'range')) return false;
  const requestControl = cacheControl(requestHeader(req, 'cache-control'));
  if (requestControl['no-store']) return false;
  if (options.respectRequestNoCache && (requestControl['no-cache'] || requestControl['max-age'] === '0')) return false;
  const authenticated = !!(requestHeader(req, 'authorization') || req?.user || req?.auth?.user || req?.auth?.id);
  if (authenticated && !options.allowAuthenticated) return false;
  if (requestHeader(req, 'cookie') && !options.allowCookies) return false;
  return true;
}

function canStoreResponse(req, target, bodyBytes, options) {
  if (String(req?.method || 'GET').toUpperCase() === 'HEAD') return { ok: false, reason: 'head-miss' };
  const statusCode = Number(target?.statusCode || 200);
  if (!options.statusCodes.has(statusCode)) return { ok: false, reason: 'status' };
  if (bodyBytes > options.maxBodyBytes) return { ok: false, reason: 'body-too-large' };
  const responseControl = cacheControl(target?.getHeader?.('cache-control'));
  if (responseControl['no-store']) return { ok: false, reason: 'no-store' };
  if (responseControl.private && !options.allowPrivate) return { ok: false, reason: 'private' };
  if (target?.getHeader?.('set-cookie') != null && !options.allowSetCookie) return { ok: false, reason: 'set-cookie' };
  const responseVary = String(target?.getHeader?.('vary') || '').trim();
  if (responseVary === '*') return { ok: false, reason: 'vary-star' };
  if (responseVary && options.allowUnkeyedVary !== true) {
    const fields = responseVary.split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean);
    if (fields.some((field) => !options.varyHeaderNames.has(field))) {
      return { ok: false, reason: 'unkeyed-vary' };
    }
  }
  if (target?.getHeader?.('content-range') != null || statusCode === 206) return { ok: false, reason: 'range' };
  const contentType = String(target?.getHeader?.('content-type') || '').toLowerCase();
  if (contentType.includes('text/event-stream') || contentType.includes('application/x-ndjson') && options.cacheNdjson !== true) {
    return { ok: false, reason: 'streaming-content-type' };
  }
  if (req?.aborted || target?.destroyed) return { ok: false, reason: 'aborted' };
  return { ok: true, statusCode };
}

function normalizeOptions(options = {}) {
  const methods = new Set(normalizeList(options.methods, ['GET', 'HEAD']).map((method) => method.toUpperCase()));
  const statuses = options.statusCodes || options.statuses || DEFAULT_STATUS_CODES;
  const statusCodes = new Set(Array.from(statuses instanceof Set ? statuses : (Array.isArray(statuses) ? statuses : [statuses]), Number).filter(Number.isInteger));
  const vary = Array.isArray(options.vary) ? [...options.vary] : (options.vary ? [options.vary] : ['query', 'headers.accept', 'headers.accept-encoding']);
  if (options.allowAuthenticated && !vary.some((entry) => entry === 'auth.id')) vary.push('auth.id');
  const varyHeaderNames = new Set(vary
    .filter((entry) => typeof entry === 'string' && entry.startsWith('headers.'))
    .map((entry) => entry.slice(8).toLowerCase()));
  return Object.freeze({
    ...options,
    methods,
    statusCodes: statusCodes.size ? statusCodes : new Set(DEFAULT_STATUS_CODES),
    vary,
    varyHeaderNames,
    maxBodyBytes: Math.max(0, Number(options.maxBodyBytes ?? options.maxBytes) || 2 * 1024 * 1024),
    allowAuthenticated: options.allowAuthenticated === true,
    allowCookies: options.allowCookies === true,
    allowPrivate: options.allowPrivate === true,
    allowSetCookie: options.allowSetCookie === true,
    respectRequestNoCache: options.respectRequestNoCache !== false,
    headerAllowlist: normalizeList(options.headerAllowlist || options.headers?.allow),
    headerDenylist: normalizeList(options.headerDenylist || options.headers?.deny),
    cacheHeader: options.cacheHeader === false ? null : String(options.cacheHeader || 'x-rawnode-cache'),
    ageHeader: options.ageHeader === false ? null : String(options.ageHeader || 'age'),
  });
}

function requestIsNotModified(req, headers = {}) {
  const etag = headers.etag;
  const ifNoneMatch = requestHeader(req, 'if-none-match');
  if (etag != null && ifNoneMatch != null) {
    const requested = String(ifNoneMatch).split(',').map((entry) => entry.trim());
    const normalized = String(etag).trim();
    if (requested.includes('*') || requested.includes(normalized)) return true;
  }

  const modified = headers['last-modified'];
  const since = requestHeader(req, 'if-modified-since');
  if (modified != null && since != null) {
    const modifiedAt = Date.parse(String(modified));
    const sinceAt = Date.parse(String(since));
    if (Number.isFinite(modifiedAt) && Number.isFinite(sinceAt) && modifiedAt <= sinceAt) return true;
  }
  return false;
}

function endCachedResponse(req, res, cached, options) {
  const target = responseTarget(res);
  const notModified = requestIsNotModified(req, cached.headers || {});
  target.statusCode = notModified ? 304 : Number(cached.statusCode || 200);
  for (const [name, value] of Object.entries(cached.headers || {})) {
    const normalized = String(name).toLowerCase();
    if (HOP_BY_HOP.has(normalized)) continue;
    if (notModified && (normalized === 'content-length' || normalized === 'content-range')) continue;
    target.setHeader?.(name, value);
  }
  if (options.cacheHeader) target.setHeader?.(options.cacheHeader, 'HIT');
  if (options.ageHeader && Number.isFinite(cached.storedAt)) {
    target.setHeader?.(options.ageHeader, String(Math.max(0, Math.floor((Date.now() - cached.storedAt) / 1000))));
  }
  const body = Buffer.isBuffer(cached.body) ? cached.body : Buffer.from(cached.body || '');
  if (notModified || String(req?.method || 'GET').toUpperCase() === 'HEAD') return target.end?.();
  return target.end?.(body);
}

/**
 * Create a bounded, production-safe RawNode route cache middleware.
 *
 * The middleware is deliberately write-behind: the response is completed first
 * and cache persistence happens asynchronously with isolated failures.
 */
export function createRouteCacheMiddleware(cacheManager, userOptions = {}) {
  if (!cacheManager || typeof cacheManager.repository !== 'function') throw new TypeError('createRouteCacheMiddleware() requires a CacheManager.');
  const options = normalizeOptions(userOptions);

  return async function routeCache(req, res, next) {
    if (!canReadRequest(req, options)) return next();
    const target = responseTarget(res);
    if (!target || typeof target.end !== 'function') return next();

    const context = { req, res, route: req.route || null, params: req.params || {}, query: req.query || {} };
    const tags = (options.tags || []).map((tag) => resolveMaybe(tag, context)).filter((tag) => tag != null);
    const tenant = resolveMaybe(options.tenant, context) || req.tenant?.id || req.tenantId || null;
    const vary = defaultVary(context, options.vary);
    const method = String(req.method || 'GET').toUpperCase() === 'HEAD' ? 'GET' : String(req.method || 'GET').toUpperCase();
    const path = req.originalUrl || req.url || req.path || '/';
    const baseKey = options.key
      ? await resolveMaybe(options.key, context)
      : `${method}:${path}:${hashKey(stableStringify(vary), 32)}`;

    let repository = cacheManager.repository(options.store)
      .namespace(options.namespace || 'route')
      .tenant(tenant)
      .tags(tags)
      .ttl(options.ttl || '30s');
    if (options.failurePolicy === 'closed') repository = repository.failClosed();
    else repository = repository.failOpen();
    if (options.codec) repository = repository.codec(options.codec);

    const cachedMeta = await repository.getWithMeta(baseKey, { quiet: true });
    if (cachedMeta.hit && cachedMeta.value && typeof cachedMeta.value === 'object') {
      return endCachedResponse(req, res, cachedMeta.value, options);
    }

    if (options.cacheHeader && !target.headersSent) target.setHeader?.(options.cacheHeader, 'MISS');
    addVaryHeader(target, options.vary
      .filter((entry) => typeof entry === 'string' && entry.startsWith('headers.'))
      .map((entry) => entry.slice(8).split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('-'))
      .join(', '));

    const originalWrite = typeof target.write === 'function' ? target.write : null;
    const originalEnd = target.end;
    const chunks = [];
    let capturedBytes = 0;
    let capture = true;
    let ended = false;
    let aborted = false;

    const onAbort = () => { aborted = true; capture = false; };
    req?.once?.('aborted', onAbort);
    target?.once?.('error', onAbort);

    const captureChunk = (chunk, encoding) => {
      if (!capture || chunk == null) return;
      const buffer = toBuffer(chunk, encoding);
      if (!buffer) { capture = false; return; }
      capturedBytes += buffer.length;
      if (capturedBytes > options.maxBodyBytes) { capture = false; chunks.length = 0; return; }
      chunks.push(Buffer.from(buffer));
    };

    const restore = () => {
      if (originalWrite) target.write = originalWrite;
      target.end = originalEnd;
      req?.off?.('aborted', onAbort);
      target?.off?.('error', onAbort);
    };

    if (originalWrite) {
      target.write = function cachedWrite(chunk, encoding, callback) {
        captureChunk(chunk, encoding);
        return Reflect.apply(originalWrite, this, arguments);
      };
    }

    target.end = function cachedEnd(chunk, encoding, callback) {
      if (ended) return Reflect.apply(originalEnd, this, arguments);
      ended = true;
      captureChunk(chunk, encoding);
      const body = capture ? Buffer.concat(chunks, capturedBytes) : null;
      const eligibility = !aborted && body ? canStoreResponse(req, target, body.length, options) : { ok: false, reason: aborted ? 'aborted' : 'capture-disabled' };
      const statusCode = Number(target.statusCode || 200);
      const headers = eligibility.ok ? normalizedResponseHeaders(target, options) : null;
      restore();

      // Complete the user response before starting cache persistence.
      const result = Reflect.apply(originalEnd, this, arguments);
      if (eligibility.ok) {
        const record = { schemaVersion: 2, statusCode, headers, body, storedAt: Date.now(), vary };
        const write = repository.put(baseKey, record, options.ttl || '30s', {
          reason: 'route-response',
          codec: options.codec,
        });
        const tracked = cacheManager.trackBackground?.(write, 'route-cache-write') || write;
        tracked.catch?.((error) => {
          try { cacheManager.logger?.warn?.('[RawNode Route Cache] Response cache write failed.', error); } catch {}
        });
      }
      return result;
    };

    try { return await next(); }
    catch (error) { restore(); throw error; }
  };
}

export default createRouteCacheMiddleware;
