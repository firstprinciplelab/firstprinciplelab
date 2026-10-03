'use strict';

import http from 'node:http';
import { fastParseUrl, parseQuery } from './parse-url.js';
import { parseCookieHeader, parseQualityHeader } from './headers.js';
import mime from '../mime/index.js';
import { compileTrustProxy } from '../security/trusted-proxy.js';

const COOKIE_CACHE = Symbol('rawnode.cookies');

function socketAddress(req) {
  return req.socket?.remoteAddress || req.connection?.remoteAddress || null;
}

function stripMappedIpv4(value) {
  return String(value || '').replace(/^::ffff:/, '');
}

function trustProxy(req) {
  const setting = req.app?.settings?.['trust proxy'];
  if (!setting) return false;
  let fn = req.app?._trustProxyFn;
  if (!fn || req.app?._trustProxySource !== setting) {
    fn = compileTrustProxy(setting);
    if (req.app) {
      req.app._trustProxyFn = fn;
      req.app._trustProxySource = setting;
    }
  }
  return !!fn(socketAddress(req), 0);
}

function firstForwarded(value) {
  return String(value || '').split(',')[0]?.trim() || '';
}

function matchRouteName(name, pattern) {
  const escaped = String(pattern)
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${escaped}$`).test(name);
}

function normalizeTypes(types) {
  const list = [];
  for (const item of types.flat()) {
    if (!item) continue;
    const raw = String(item);
    if (raw.includes('/')) list.push(raw);
    else if (raw === 'json') list.push('application/json');
    else if (raw === 'html') list.push('text/html');
    else if (raw === 'text') list.push('text/plain');
    else list.push(mime.fromExtension(raw) || raw);
  }
  return list;
}

function parseRanges(header, size) {
  if (!header || !String(header).toLowerCase().startsWith('bytes=')) return -2;
  const output = [];
  for (const part of String(header).slice(6).split(',')) {
    const [left, right] = part.trim().split('-', 2);
    let start;
    let end;
    if (!left) {
      const suffix = Number(right);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) continue;
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(left);
      end = right ? Number(right) : size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) continue;
      if (start >= size) continue;
      end = Math.min(end, size - 1);
    }
    output.push({ start, end });
  }
  return output.length ? output : -1;
}

export class RawRequest extends http.IncomingMessage {
  constructor(socket) {
    super(socket);
    this.params = Object.create(null);
    this.baseUrl = '';
    this.originalUrl = '';
    this._parsedUrl = null;
    this.body = undefined;
    this.context = null;
    // this.id = null;
    // this.signal = null;
    // this.abortController = null;

        this.id = null;
    // Own data property: do not assign through IncomingMessage's getter.
    Object.defineProperty(this, 'signal', {
      value: null,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    this.abortController = null;
    this.route = null;
    this.routeName = null;
    this.domainParams = null;
  }

  _ensureParsed() {
    const url = this.url || '/';
    const current = this._parsedUrl;
    if (current && current._url === url) return current;
    const parsed = fastParseUrl(url);
    parsed._url = url;
    this._parsedUrl = parsed;
    return parsed;
  }

  get path() {
    return this._ensureParsed().path;
  }

  get query() {
    const parsed = this._ensureParsed();
    if (parsed.query) return parsed.query;
    parsed.query = parseQuery(parsed.rawQuery, { maxKeys: this.app?.settings?.['query max keys'] ?? 1_000 });
    return parsed.query;
  }

  get(name) {
    let key = String(name).toLowerCase();
    if (key === 'referrer') key = 'referer';
    return this.headers?.[key];
  }

  header(name) {
    return this.get(name);
  }

  accepts(...types) {
    const offered = normalizeTypes(types);
    if (!offered.length) return parseQualityHeader(this.get('accept')).map((entry) => entry.token);
    const best = mime.best(offered, { acceptHeader: this.get('accept') });
    return best?.type || false;
  }

  acceptsEncodings(...encodings) {
    const parsed = parseQualityHeader(this.get('accept-encoding'));
    if (!encodings.length) return parsed.filter((entry) => entry.q > 0).map((entry) => entry.token);
    for (const item of parsed) {
      if (item.q <= 0) continue;
      const found = encodings.flat().find((encoding) => String(encoding).toLowerCase() === item.token || item.token === '*');
      if (found) return found;
    }
    return false;
  }

  acceptsLanguages(...languages) {
    const parsed = parseQualityHeader(this.get('accept-language'));
    if (!languages.length) return parsed.filter((entry) => entry.q > 0).map((entry) => entry.token);
    for (const item of parsed) {
      if (item.q <= 0) continue;
      const found = languages.flat().find((language) => {
        const value = String(language).toLowerCase();
        return item.token === '*' || value === item.token || value.startsWith(`${item.token}-`) || item.token.startsWith(`${value}-`);
      });
      if (found) return found;
    }
    return false;
  }

  is(...types) {
    const contentType = String(this.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType) return false;
    for (const candidate of normalizeTypes(types)) {
      const value = String(candidate).toLowerCase();
      if (value === '*/*' || value === contentType) return candidate;
      if (value.endsWith('/*') && contentType.startsWith(value.slice(0, -1))) return candidate;
      if (value === 'application/json' && contentType.endsWith('+json')) return candidate;
    }
    return false;
  }

  range(size, options = {}) {
    const ranges = parseRanges(this.get('range'), Number(size));
    if (!Array.isArray(ranges) || options.combine !== true || ranges.length < 2) return ranges;
    ranges.sort((a, b) => a.start - b.start);
    const combined = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
      const last = combined[combined.length - 1];
      const current = ranges[i];
      if (current.start <= last.end + 1) last.end = Math.max(last.end, current.end);
      else combined.push(current);
    }
    return combined;
  }

  get protocol() {
    if (this._protocolOverride) return this._protocolOverride;
    if (trustProxy(this)) {
      const forwarded = firstForwarded(this.headers?.['x-forwarded-proto']);
      if (forwarded) return forwarded.toLowerCase();
    }
    return this.socket?.encrypted ? 'https' : 'http';
  }

  get secure() {
    return this.protocol === 'https';
  }

  get hostname() {
    if (this._hostnameOverride) return this._hostnameOverride;
    let host = trustProxy(this) ? firstForwarded(this.headers?.['x-forwarded-host']) : '';
    if (!host) host = Array.isArray(this.headers?.host) ? this.headers.host[0] : String(this.headers?.host || '');
    if (host.startsWith('[')) {
      const end = host.indexOf(']');
      return end === -1 ? host : host.slice(1, end);
    }
    return host.replace(/:\d+$/, '');
  }

  get subdomains() {
    const offset = Math.max(0, Number(this.app?.settings?.['subdomain offset']) || 2);
    return this.hostname.split('.').reverse().slice(offset);
  }

  get ip() {
    return this._ipOverride || this.ips[0] || stripMappedIpv4(socketAddress(this)) || null;
  }

  get ips() {
    if (Array.isArray(this._ipsOverride)) return this._ipsOverride;
    if (!trustProxy(this)) {
      const address = stripMappedIpv4(socketAddress(this));
      return address ? [address] : [];
    }
    const forwarded = String(this.headers?.['x-forwarded-for'] || '')
      .split(',')
      .map((entry) => stripMappedIpv4(entry.trim()))
      .filter(Boolean);
    const remote = stripMappedIpv4(socketAddress(this));
    if (remote) forwarded.push(remote);
    return forwarded;
  }

  get fresh() {
    const method = String(this.method || 'GET').toUpperCase();
    const status = Number(this.res?.statusCode || 0);
    if ((method !== 'GET' && method !== 'HEAD') || !((status >= 200 && status < 300) || status === 304)) return false;
    const noneMatch = this.get('if-none-match');
    const etag = this.res?.getHeader?.('ETag');
    if (noneMatch && etag) {
      const values = String(noneMatch).split(',').map((entry) => entry.trim());
      return values.includes('*') || values.includes(String(etag)) || values.includes(String(etag).replace(/^W\//, ''));
    }
    const modifiedSince = this.get('if-modified-since');
    const lastModified = this.res?.getHeader?.('Last-Modified');
    if (modifiedSince && lastModified) {
      const since = Date.parse(String(modifiedSince));
      const modified = Date.parse(String(lastModified));
      return Number.isFinite(since) && Number.isFinite(modified) && modified <= since;
    }
    return false;
  }

  get stale() {
    return !this.fresh;
  }

  get xhr() {
    return String(this.get('x-requested-with') || '').toLowerCase() === 'xmlhttprequest';
  }

  throwIfAborted() {
    if (this.signal?.aborted) {
      const reason = this.signal.reason;
      if (reason instanceof Error) throw reason;
      throw Object.assign(new Error('Request aborted'), { code: 'HTTP_REQUEST_ABORTED', reason });
    }
  }

  get cookies() {
    if (!this[COOKIE_CACHE]) this[COOKIE_CACHE] = parseCookieHeader(this.get('cookie'));
    return this[COOKIE_CACHE];
  }

  get wantsJson() {
    if (this.xhr) return true;
    const accepted = this.accepts('application/json', 'text/html');
    return accepted === 'application/json';
  }

  get fullUrl() {
    const host = this.get('host') || 'localhost';
    return `${this.protocol}://${host}${this.originalUrl || this.url || '/'}`;
  }

  routeIs(...patterns) {
    const name = String(this.routeName || '');
    return patterns.flat().some((pattern) => matchRouteName(name, pattern));
  }


  input(key, fallback = undefined) {
    const sources = [this.body, this.query, this.params];
    for (const source of sources) {
      if (source && typeof source === 'object' && Object.prototype.hasOwnProperty.call(source, key)) return source[key];
    }
    return fallback;
  }

  only(...keys) {
    const output = Object.create(null);
    for (const key of keys.flat()) {
      const value = this.input(key);
      if (value !== undefined) output[key] = value;
    }
    return output;
  }

  except(...keys) {
    const excluded = new Set(keys.flat().map(String));
    const output = Object.create(null);
    for (const source of [this.params, this.query, this.body]) {
      if (!source || typeof source !== 'object') continue;
      for (const [key, value] of Object.entries(source)) {
        if (!excluded.has(key) && !Object.prototype.hasOwnProperty.call(output, key)) output[key] = value;
      }
    }
    return output;
  }
}
