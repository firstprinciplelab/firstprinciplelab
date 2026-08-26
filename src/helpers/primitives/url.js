'use strict';
export function urlJoin(...parts) {
  const values = parts.flat().filter((value) => value != null && value !== '').map(String); if (!values.length) return '';
  const first = values.shift(); const scheme = first.match(/^[a-z][a-z0-9+.-]*:\/\//i)?.[0] || ''; const base = scheme ? first.slice(scheme.length) : first;
  const joined = [base, ...values].map((value, index) => index === 0 ? value.replace(/\/+$/g, '') : value.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
  return `${scheme}${joined}`;
}
export function withQuery(input, values = {}) { const url = new URL(String(input), 'http://rawnode.local'); for (const [key, value] of Object.entries(values || {})) { if (value == null) url.searchParams.delete(key); else if (Array.isArray(value)) { url.searchParams.delete(key); for (const child of value) url.searchParams.append(key, String(child)); } else url.searchParams.set(key, String(value)); } return /^[a-z][a-z0-9+.-]*:\/\//i.test(String(input)) ? url.toString() : `${url.pathname}${url.search}${url.hash}`; }
export function isSafeUrl(input, options = {}) { try { const url = new URL(String(input), options.base || 'http://rawnode.local'); const protocols = new Set(options.protocols || ['http:', 'https:']); if (!protocols.has(url.protocol)) return false; if (options.sameOrigin && options.base && url.origin !== new URL(options.base).origin) return false; return true; } catch { return false; } }
export function normalizePath(input = '/') {
  const source = String(input || '/');
  const match = source.match(/^([^?#]*)([?#].*)?$/);
  const pathname = `/${match?.[1] || ''}`.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
  return `${pathname}${match?.[2] || ''}`;
}
