'use strict';

export async function input(req) {
  if (!req) return {};
  for (const method of ['validated', 'all', 'body', 'input']) {
    if (typeof req[method] === 'function') {
      const value = await req[method]();
      if (value && typeof value === 'object') return value;
    }
  }
  if (req.body && typeof req.body === 'object') return req.body;
  return {};
}

export function routeParam(req, name) {
  if (typeof req?.param === 'function') return req.param(name);
  if (typeof req?.params === 'function') return req.params(name);
  return req?.params?.[name] ?? req?.route?.params?.[name] ?? null;
}

export function requestPath(req) {
  const source = typeof req?.path === 'function'
    ? req.path()
    : req?.pathname ?? req?.url ?? req?.raw?.url ?? '/';
  return String(source || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
}

export function queryValue(req, name, fallback = null) {
  if (typeof req?.query === 'function') {
    const value = req.query(name);
    return value == null ? fallback : value;
  }
  return req?.query?.[name] ?? fallback;
}
