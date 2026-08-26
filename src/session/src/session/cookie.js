'use strict';

// src/session/cookie.js
// Hardened RFC6265-style parsing/serialization with bounded input and prefix support.

import { Buffer } from 'node:buffer';
import { SessionCookieError } from './errors.js';

const DANGEROUS_COOKIE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const COOKIE_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const CONTROL = /[\u0000-\u001F\u007F]/;

function isDate(value) { return value && typeof value.toUTCString === 'function'; }

function normalizeSameSite(value) {
  const normalized = String(value == null ? 'Lax' : value).toLowerCase();
  if (normalized === 'lax') return 'Lax';
  if (normalized === 'strict') return 'Strict';
  if (normalized === 'none') return 'None';
  throw new SessionCookieError('sameSite must be Lax, Strict, or None.', { code: 'SESSION_COOKIE_SAMESITE_INVALID' });
}

function assertCookieName(name) {
  const normalized = String(name || '').trim();
  if (!normalized || !COOKIE_NAME.test(normalized)) {
    throw new SessionCookieError('Cookie name contains invalid characters.', { code: 'SESSION_COOKIE_NAME_INVALID' });
  }
  return normalized;
}

function assertAttribute(value, name) {
  if (value == null) return;
  const normalized = String(value);
  if (CONTROL.test(normalized) || normalized.includes(';')) {
    throw new SessionCookieError(`Cookie ${name} contains invalid control or delimiter characters.`, { code: 'SESSION_COOKIE_ATTRIBUTE_INVALID', details: { attribute: name } });
  }
}

export function cookieProfile(name = 'strict', overrides = {}) {
  const profile = String(name || 'strict').toLowerCase();
  const base = profile === 'spa'
    ? { path: '/', httpOnly: true, sameSite: 'Lax', secure: 'auto' }
    : profile === 'cross-site'
      ? { path: '/', httpOnly: true, sameSite: 'None', secure: true, partitioned: false }
      : profile === 'dev'
        ? { path: '/', httpOnly: true, sameSite: 'Lax', secure: false }
        : { path: '/', httpOnly: true, sameSite: 'Strict', secure: 'auto' };
  return { ...base, ...(overrides || {}) };
}

export function stripCookiePrefix(name) {
  return String(name || '').replace(/^__(?:Host|Secure)-/i, '');
}

export function applyCookiePrefixPolicy(cookieName, options = {}) {
  let name = assertCookieName(cookieName);
  const opt = { ...(options || {}) };
  const normalized = String(opt.prefixPolicy || opt.prefix || 'none').toLowerCase();

  if (normalized === 'host' || normalized === '__host') {
    name = `__Host-${stripCookiePrefix(name)}`;
    opt.secure = true;
    opt.path = '/';
    delete opt.domain;
  } else if (normalized === 'secure' || normalized === '__secure') {
    name = `__Secure-${stripCookiePrefix(name)}`;
    opt.secure = true;
  } else if (normalized === 'auto') {
    const secure = opt.secure === true;
    const rootPath = opt.path == null || opt.path === '/';
    const domainless = !opt.domain;
    if (secure && rootPath && domainless) {
      name = `__Host-${stripCookiePrefix(name)}`;
      opt.path = '/';
      delete opt.domain;
    } else if (secure) {
      name = `__Secure-${stripCookiePrefix(name)}`;
    } else {
      name = stripCookiePrefix(name);
    }
  } else if (normalized === 'none') {
    name = stripCookiePrefix(name);
  } else {
    throw new SessionCookieError(`Unsupported cookie prefix policy '${normalized}'.`, { code: 'SESSION_COOKIE_PREFIX_POLICY_INVALID' });
  }

  return { name, options: opt };
}

/** maxAge is seconds. secure must already be resolved to a boolean. */
export function serialize(name, value, options = {}) {
  const opt = { ...(options || {}) };
  const applied = applyCookiePrefixPolicy(name, opt);
  name = applied.name;
  Object.assign(opt, applied.options);

  assertAttribute(opt.path || '/', 'path');
  assertAttribute(opt.domain, 'domain');

  let output = `${encodeURIComponent(name)}=${encodeURIComponent(value == null ? '' : String(value))}`;
  if (opt.maxAge != null) {
    const maxAge = Number(opt.maxAge);
    if (!Number.isFinite(maxAge)) throw new SessionCookieError('maxAge must be a finite number of seconds.', { code: 'SESSION_COOKIE_MAX_AGE_INVALID' });
    output += `; Max-Age=${Math.floor(maxAge)}`;
  }
  if (opt.domain) output += `; Domain=${String(opt.domain)}`;
  output += `; Path=${opt.path ? String(opt.path) : '/'}`;
  if (opt.expires != null) {
    if (!isDate(opt.expires)) throw new SessionCookieError('expires must be a Date.', { code: 'SESSION_COOKIE_EXPIRES_INVALID' });
    output += `; Expires=${opt.expires.toUTCString()}`;
  }
  if (opt.httpOnly !== false) output += '; HttpOnly';
  if (opt.secure === true) output += '; Secure';

  const sameSite = normalizeSameSite(opt.sameSite);
  if (sameSite === 'None' && opt.secure !== true) throw new SessionCookieError('SameSite=None cookies must be Secure.', { code: 'SESSION_COOKIE_SAMESITE_SECURE' });
  output += `; SameSite=${sameSite}`;

  if (opt.priority) {
    const priority = String(opt.priority).toLowerCase();
    if (priority === 'high') output += '; Priority=High';
    else if (priority === 'medium') output += '; Priority=Medium';
    else if (priority === 'low') output += '; Priority=Low';
    else throw new SessionCookieError('Cookie priority must be Low, Medium, or High.', { code: 'SESSION_COOKIE_PRIORITY_INVALID' });
  }

  if (opt.partitioned === true) {
    if (opt.secure !== true) throw new SessionCookieError('Partitioned cookies must be Secure.', { code: 'SESSION_COOKIE_PARTITIONED_SECURE' });
    output += '; Partitioned';
  }
  return output;
}

export function parseCookieHeader(header, options = {}) {
  const cookies = Object.create(null);
  const pairs = [];
  const duplicates = new Map();
  const rejections = [];
  if (!header || typeof header !== 'string') {
    return { cookies, pairs, duplicates, rejected: null, rejections, tooLarge: false };
  }

  const maxPairs = finite(options.maxPairs, 256, 1);
  const maxBytes = finite(options.maxBytes, 16 * 1024, 1);
  const duplicate = options.duplicate || 'last';
  const byteLength = Buffer.byteLength(header);
  if (byteLength > maxBytes) {
    return {
      cookies,
      pairs,
      duplicates,
      rejected: 'too_large',
      rejections,
      tooLarge: true,
      bytes: byteLength,
      maxBytes,
    };
  }

  let rejected = null;
  const rawPairs = header.split(';');
  if (rawPairs.length > maxPairs) rejected = 'too_many_pairs';

  for (let index = 0; index < rawPairs.length && pairs.length < maxPairs; index++) {
    const pair = rawPairs[index];
    const equal = pair.indexOf('=');
    if (equal < 0) continue;
    let key = pair.slice(0, equal).trim();
    if (!key) continue;
    try { key = decodeURIComponent(key); }
    catch { rejections.push({ index, reason: 'name_decode' }); continue; }
    if (DANGEROUS_COOKIE_KEYS.has(key) || !COOKIE_NAME.test(key)) {
      rejections.push({ index, reason: 'name_invalid' });
      continue;
    }

    let rawValue = pair.slice(equal + 1).trim();
    if (rawValue.startsWith('"') && rawValue.endsWith('"') && rawValue.length >= 2) rawValue = rawValue.slice(1, -1);
    let value;
    try { value = decodeURIComponent(rawValue); }
    catch { rejections.push({ index, reason: 'value_decode', key }); continue; }

    const occurrence = { key, value, index };
    pairs.push(occurrence);
    if (Object.prototype.hasOwnProperty.call(cookies, key)) {
      const list = duplicates.get(key) || [{ key, value: cookies[key], index: -1 }];
      list.push(occurrence);
      duplicates.set(key, list);
      if (duplicate === 'reject') {
        rejected = 'duplicate';
        continue;
      }
      if (duplicate === 'first') continue;
    }
    cookies[key] = value;
  }

  return { cookies, pairs, duplicates, rejected, rejections, tooLarge: false };
}

/** Compatibility API: returns a null-prototype cookie map. */
export function parse(header, options = {}) {
  return parseCookieHeader(header, options).cookies;
}

function finite(value, fallback, minimum) {
  const normalized = Number(value);
  return Number.isSafeInteger(normalized) && normalized >= minimum ? normalized : fallback;
}

export default { serialize, parse, parseCookieHeader, cookieProfile, applyCookiePrefixPolicy, stripCookiePrefix };
