'use strict';

// src/session/csrf.js
// Intent-scoped, optionally masked CSRF tokens with origin/fetch-metadata checks.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);
const MASK_PREFIX = 'RNCSRF1';

function headersOf(req) { return req?.headers || req?.raw?.headers || Object.create(null); }
function getHeader(req, name) {
  const headers = headersOf(req);
  return headers[name] || headers[String(name).toLowerCase()] || headers[String(name).toUpperCase()];
}
function bodyToken(req, field, allowQuery) {
  const body = req?.body || req?.parsedBody;
  if (body && typeof body === 'object' && body[field] != null) return body[field];
  if (allowQuery) {
    const query = req?.query;
    if (query && typeof query === 'object' && query[field] != null) return query[field];
  }
  return null;
}
function escapeAttribute(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function safeCsrfEqual(left, right) {
  if (!left || !right) return false;
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function maskCsrfToken(token) {
  const clear = Buffer.from(String(token || ''), 'utf8');
  if (!clear.length) return '';
  const mask = randomBytes(clear.length);
  const masked = Buffer.allocUnsafe(clear.length);
  for (let index = 0; index < clear.length; index++) masked[index] = clear[index] ^ mask[index];
  return `${MASK_PREFIX}.${mask.toString('base64url')}.${masked.toString('base64url')}`;
}

export function unmaskCsrfToken(value) {
  const token = String(value || '');
  if (!token.startsWith(`${MASK_PREFIX}.`)) return token;
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  try {
    const mask = Buffer.from(parts[1], 'base64url');
    const masked = Buffer.from(parts[2], 'base64url');
    if (!mask.length || mask.length !== masked.length) return '';
    const clear = Buffer.allocUnsafe(mask.length);
    for (let index = 0; index < mask.length; index++) clear[index] = mask[index] ^ masked[index];
    return clear.toString('utf8');
  } catch { return ''; }
}

export function createCsrfMiddleware(options = {}) {
  const field = options.field || '_token';
  const headerNames = options.headers || ['x-csrf-token', 'x-xsrf-token'];
  const exceptions = normalizeExceptions(options.except || []);
  const intent = options.intent || 'default';
  const safeMethods = new Set((options.safeMethods || [...SAFE_METHODS]).map((method) => String(method).toUpperCase()));
  const allowQuery = options.allowQuery === true;
  const validateOrigin = options.validateOrigin === true;
  const validateFetchMetadata = options.validateFetchMetadata === true;
  const trustedOrigins = compileOrigins(options.trustedOrigins || []);

  return async function csrfMiddleware(req, res, next) {
    const method = String(req?.method || req?.raw?.method || 'GET').toUpperCase();
    const url = String(req?.path || req?.url || req?.raw?.url || '');
    if (safeMethods.has(method) || isExcepted(exceptions, req, url)) return next();

    if (!req.session || typeof req.session.verifyCsrf !== 'function') {
      return sendCsrfError(req, res, 500, 'Session middleware must run before CSRF middleware.', 'csrf_session_missing');
    }

    if (validateFetchMetadata) {
      const site = String(getHeader(req, 'sec-fetch-site') || '').toLowerCase();
      if (site === 'cross-site') {
        return sendCsrfError(req, res, options.status || 419, 'Cross-site request rejected.', 'csrf_fetch_metadata_rejected');
      }
    }

    if (validateOrigin && !originAllowed(req, trustedOrigins, options)) {
      return sendCsrfError(req, res, options.status || 419, 'Request origin is not trusted.', 'csrf_origin_rejected');
    }

    let token = bodyToken(req, field, allowQuery);
    if (!token) {
      for (const header of headerNames) {
        token = getHeader(req, header);
        if (token) break;
      }
    }

    const resolvedIntent = typeof intent === 'function' ? intent(req) : intent;
    const ok = req.session.verifyCsrf(token, resolvedIntent);
    if (!ok) {
      return sendCsrfError(
        req,
        res,
        options.status || 419,
        options.message || 'CSRF token mismatch.',
        token ? 'csrf_token_mismatch' : 'csrf_token_missing',
      );
    }
    return next();
  };
}

export function csrfField(req, intent = 'default', field = '_token') {
  const token = req?.session?.csrfToken?.(intent) || '';
  return `<input type="hidden" name="${escapeAttribute(field)}" value="${escapeAttribute(token)}">`;
}

export function csrfMeta(req, intent = 'default') {
  const token = req?.session?.csrfToken?.(intent) || '';
  return `<meta name="csrf-token" content="${escapeAttribute(token)}">`;
}

export function csrfHeader(req, intent = 'default', header = 'x-csrf-token') {
  return { [String(header).toLowerCase()]: req?.session?.csrfToken?.(intent) || '' };
}

function normalizeExceptions(input) {
  return (Array.isArray(input) ? input : [input]).filter(Boolean);
}
function isExcepted(exceptions, req, url) {
  for (const exception of exceptions) {
    if (typeof exception === 'function' && exception(req) === true) return true;
    if (exception instanceof RegExp && exception.test(url)) return true;
    if (typeof exception === 'string' && (exception === url || wildcard(exception, url))) return true;
  }
  return false;
}
function wildcard(pattern, value) {
  if (!pattern.includes('*')) return false;
  const expression = `^${pattern.split('*').map(escapeRegex).join('.*')}$`;
  return new RegExp(expression).test(value);
}
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function compileOrigins(input) {
  return (Array.isArray(input) ? input : String(input || '').split(','))
    .map((value) => String(value).trim())
    .filter(Boolean);
}
function requestOrigin(req) {
  const protocol = req?.protocol || (req?.secure || req?._secure || req?.raw?.socket?.encrypted ? 'https' : 'http');
  const host = req?.hostname || getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  if (!host) return null;
  const normalizedHost = String(host).split(',')[0].trim();
  return `${String(protocol).replace(/:$/, '')}://${normalizedHost}`;
}
function originAllowed(req, trusted, options) {
  const origin = getHeader(req, 'origin');
  const referer = getHeader(req, 'referer');
  const candidate = origin || (referer ? safeOrigin(referer) : null);
  if (!candidate) return options.requireOrigin !== true;
  const expected = requestOrigin(req);
  if (expected && safeOrigin(candidate) === safeOrigin(expected)) return true;
  const normalized = safeOrigin(candidate);
  for (const rule of trusted) {
    if (rule === '*') return true;
    if (safeOrigin(rule) === normalized) return true;
    if (rule.startsWith('*.')) {
      try {
        const host = new URL(normalized).hostname;
        if (host.endsWith(rule.slice(1))) return true;
      } catch {}
    }
  }
  return false;
}
function safeOrigin(value) {
  try { return new URL(String(value)).origin; }
  catch { return String(value || '').replace(/\/$/, ''); }
}

function sendCsrfError(req, res, status, message, code) {
  const payload = { error: message, code };
  const accept = String(getHeader(req, 'accept') || '');
  const wantsJson = accept.includes('application/json')
    || String(getHeader(req, 'x-requested-with') || '').toLowerCase() === 'xmlhttprequest'
    || req?.expectsJson?.() === true;
  if (res && typeof res.status === 'function' && wantsJson && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  const raw = res?.raw || res;
  if (!raw) return undefined;
  raw.statusCode = status;
  if (wantsJson) {
    raw.setHeader?.('content-type', 'application/json; charset=utf-8');
    return raw.end?.(JSON.stringify(payload));
  }
  raw.setHeader?.('content-type', 'text/plain; charset=utf-8');
  return raw.end?.(message);
}

export default createCsrfMiddleware;
