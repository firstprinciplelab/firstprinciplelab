'use strict';

import { idempotencyKey } from '../Support/ids.js';

export function requestParam(req, name, fallback = null) {
  const params = typeof req?.params === 'function'
    ? req.params()
    : req?.params || {};
  return params?.[name] ?? fallback;
}

export async function requestInput(req) {
  if (typeof req?.all === 'function') {
    try { return await req.all(); } catch {}
  }
  if (typeof req?.input === 'function') {
    try {
      const value = await req.input();
      if (value && typeof value === 'object') return value;
    } catch {}
  }
  if (req?.body && typeof req.body === 'object') return req.body;
  if (req?.raw?.body && typeof req.raw.body === 'object') return req.raw.body;
  return {};
}

export function requestHeader(req, name, fallback = null) {
  if (typeof req?.header === 'function') {
    try {
      const value = req.header(name);
      if (value != null) return value;
    } catch {}
  }
  const headers = req?.headers || req?.raw?.headers || {};
  return headers?.[String(name).toLowerCase()]
    ?? headers?.[name]
    ?? fallback;
}

export function requestId(req) {
  return String(
    req?.requestId
    || req?.id
    || requestHeader(req, 'x-request-id')
    || idempotencyKey('request'),
  );
}

export function requestPath(req) {
  const source = typeof req?.path === 'function'
    ? req.path()
    : req?.pathname ?? req?.path ?? req?.url ?? req?.raw?.url ?? '/';
  return String(source || '/').split(/[?#]/, 1)[0] || '/';
}

export default {
  requestParam,
  requestInput,
  requestHeader,
  requestId,
  requestPath,
};
