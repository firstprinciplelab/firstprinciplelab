'use strict';
import { appendVary } from '../support/headers.js';
import { ForbiddenError } from '../errors/HttpError.js';

function normalizeList(value, fallback = []) {
  if (value == null) return Array.isArray(fallback) ? fallback.slice() : fallback;
  if (Array.isArray(value)) return value.map((item) => (item instanceof RegExp || typeof item === 'function') ? item : String(item).trim()).filter(Boolean);
  if (value instanceof RegExp || typeof value === 'function') return [value];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

async function originAllowed(rule, origin, req) {
  if (rule === true || rule === '*') return true;
  if (typeof rule === 'function') return !!(await rule(origin, req));
  const list = normalizeList(rule);
  for (const item of list) {
    if (typeof item === 'function' && await item(origin, req)) return true;
    if (item === origin) return true;
    if (item instanceof RegExp) {
      item.lastIndex = 0;
      if (item.test(origin)) return true;
    }
    if (String(item).startsWith('*.')) {
      try {
        const host = new URL(origin).hostname;
        const suffix = String(item).slice(1);
        if (host.endsWith(suffix) && host !== suffix.slice(1)) return true;
      } catch {}
    }
  }
  return false;
}

export function cors(options = {}) {
  const methods = normalizeList(options.methods, ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS']).map((x) => x.toUpperCase());
  const allowedHeaders = normalizeList(options.allowedHeaders || options.headers);
  const exposedHeaders = normalizeList(options.exposedHeaders);
  const credentials = options.credentials === true;
  const maxAge = Math.max(0, Number(options.maxAge || 600));
  const originRule = options.origin ?? options.origins ?? '*';

  return async function corsMiddleware(req, res, next) {
    try {
      const origin = req.get?.('origin') || req.headers?.origin;
      if (!origin) return next();
      const allowed = await originAllowed(originRule, origin, req);
      if (!allowed) {
        if (options.reject === true) return next(new ForbiddenError('CORS origin denied', { code: 'CORS_ORIGIN_DENIED' }));
        return next();
      }

      res.setHeader('Vary', appendVary(res.getHeader('Vary'), 'Origin'));
      res.setHeader('Access-Control-Allow-Origin', originRule === '*' && !credentials ? '*' : origin);
      if (credentials) res.setHeader('Access-Control-Allow-Credentials', 'true');
      if (exposedHeaders.length) res.setHeader('Access-Control-Expose-Headers', exposedHeaders.join(', '));

      if (String(req.method || '').toUpperCase() !== 'OPTIONS' || !req.headers?.['access-control-request-method']) return next();
      res.setHeader('Vary', appendVary(res.getHeader('Vary'), 'Access-Control-Request-Method'));
      const requestedMethod = String(req.headers['access-control-request-method']).toUpperCase();
      if (!methods.includes(requestedMethod)) return next(new ForbiddenError('CORS method denied', { code: 'CORS_METHOD_DENIED' }));
      res.setHeader('Access-Control-Allow-Methods', methods.join(', '));
      const requestedHeaders = String(req.headers['access-control-request-headers'] || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (requestedHeaders.length) {
        res.setHeader('Vary', appendVary(res.getHeader('Vary'), 'Access-Control-Request-Headers'));
      }
      if (allowedHeaders.length) {
        const allowedSet = new Set(allowedHeaders.map((x) => x.toLowerCase()));
        if (requestedHeaders.some((x) => !allowedSet.has(x.toLowerCase()))) return next(new ForbiddenError('CORS header denied', { code: 'CORS_HEADER_DENIED' }));
        res.setHeader('Access-Control-Allow-Headers', allowedHeaders.join(', '));
      } else if (requestedHeaders.length) {
        res.setHeader('Access-Control-Allow-Headers', requestedHeaders.join(', '));
      }
      if (maxAge > 0) res.setHeader('Access-Control-Max-Age', String(maxAge));
      res.statusCode = options.optionsSuccessStatus || 204;
      res.end();
    } catch (error) {
      next(error);
    }
  };
}
