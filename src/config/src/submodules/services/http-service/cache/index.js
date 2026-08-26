'use strict';
import { URL } from "url";

// moved import for { URL }

function originKeyFromUrl(u) {
  const url = typeof u === 'string' ? new URL(u) : u;
  return url.protocol + '//' + url.hostname + ':' + String(url.port || (url.protocol === 'https:' ? 443 : 80));
}

function defaultNormalizeKey(method, urlStr) {
  return method.toUpperCase() + ' ' + new URL(urlStr).toString();
}

function InMemoryCache(opts) {
  const o = opts || {};
  this.defaultTtlMs = typeof o.defaultTtlMs === 'number' && o.defaultTtlMs >= 0 ? o.defaultTtlMs : 300000;
  this.store = new Map();
  this.perOriginTtl = new Map();
}

InMemoryCache.prototype.setOriginTtl = function setOriginTtl(urlStr, ttlMs) {
  const k = originKeyFromUrl(urlStr);
  const t = typeof ttlMs === 'number' && ttlMs >= 0 ? ttlMs : this.defaultTtlMs;
  this.perOriginTtl.set(k, t);
};

InMemoryCache.prototype._ttlFor = function _ttlFor(urlStr) {
  const k = originKeyFromUrl(urlStr);
  if (this.perOriginTtl.has(k) === true) return this.perOriginTtl.get(k);
  return this.defaultTtlMs;
};

InMemoryCache.prototype.get = function get(method, urlStr) {
  const key = defaultNormalizeKey(method, urlStr);
  const entry = this.store.get(key);
  if (entry === undefined) return null;
  if (entry.expiresAt !== 0 && Date.now() >= entry.expiresAt) {
    this.store.delete(key);
    return null;
  }
  return entry;
};

InMemoryCache.prototype.put = function put(method, urlStr, value) {
  const key = defaultNormalizeKey(method, urlStr);
  const ttl = this._ttlFor(urlStr);
  const expiresAt = ttl === 0 ? 0 : (Date.now() + ttl);
  const v = {
    etag: value.etag || null,
    lastModified: value.lastModified || null,
    body: value.body || null,
    headers: value.headers || null,
    status: value.status || 200,
    storedAt: Date.now(),
    expiresAt: expiresAt
  };
  this.store.set(key, v);
  return v;
};

export default { InMemoryCache, defaultNormalizeKey };
export  { InMemoryCache, defaultNormalizeKey };


