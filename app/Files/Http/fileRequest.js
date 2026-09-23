'use strict';

export async function requestInput(req) {
  for (const method of ['validated', 'all', 'body', 'input']) {
    if (typeof req?.[method] === 'function') {
      const value = await req[method]();
      if (value && typeof value === 'object') return value;
    }
  }
  return req?.body && typeof req.body === 'object' ? req.body : {};
}

export function param(req, name) {
  if (typeof req?.param === 'function') return req.param(name);
  if (typeof req?.params === 'function') return req.params(name);
  return req?.params?.[name] ?? req?.route?.params?.[name] ?? null;
}

export function query(req, name, fallback = null) {
  if (typeof req?.query === 'function') {
    const value = req.query(name);
    return value == null ? fallback : value;
  }
  return req?.query?.[name] ?? fallback;
}
