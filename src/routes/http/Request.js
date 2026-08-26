'use strict';

// src/http/Request.js

import { createRequire as __createRequire } from "node:module";
const require = __createRequire(import.meta.url);

import Validator  from '#validator';
const {SchemaValidator} = Validator

const AMP = 38;   // '&'
const EQ = 61;    // '='


// Add near the top (after constants / helpers)
const REQ_POOL_MAX = 8192;
const REQ_POOL = [];

const AUTH_USER_MIRROR = Symbol('rawnode.auth.user.mirror');
const REQ_MACROS = new Map();

function isThenable(x) {
  return x !== null && (typeof x === 'object' || typeof x === 'function') && typeof x.then === 'function';
}

function safeResolveRequestService(app, ...keys) {
  for (const key of keys) {
    try {
      const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
      if (value !== undefined && value !== null) return value;
    } catch {}
  }
  return null;
}

/**
 * Mirrors guard.user() -> req.user with zero extra auth calls.
 * - Only wraps once per guard instance.
 * - Does nothing unless req.auth is assigned.
 */
function mirrorGuardUserToRequestUser(req, guard) {
  if (!guard || (typeof guard !== 'object' && typeof guard !== 'function')) return;

  // Avoid double wrapping (in case middleware sets req.auth more than once)
  try {
    if (guard[AUTH_USER_MIRROR]) return;
    guard[AUTH_USER_MIRROR] = true;
  } catch {
    return;
  }

  const originalUser = guard.user;
  if (typeof originalUser === 'function') {
    guard.user = function () {
      const out = originalUser.apply(this, arguments);

      if (isThenable(out)) {
        return out.then((u) => {
          req.user = u ?? null;
          return u ?? null;
        });
      }

      req.user = out ?? null;
      return out ?? null;
    };
  }

  const originalSetUser = guard.setUser;
  if (typeof originalSetUser === 'function') {
    guard.setUser = function (user) {
      req.user = user ?? null;
      return originalSetUser.apply(this, arguments);
    };
  }
}

function decodeQS(str) {
  // Only decode when needed (fast path)
  if (str.indexOf('%') === -1 && str.indexOf('+') === -1) return str;
  // '+' should decode to space in x-www-form-urlencoded-ish query strings
  if (str.indexOf('+') !== -1) str = str.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export class Request {
  constructor(rawReq) {
    // Allocate once per Request instance
    this.query = Object.create(null);

    // Hot fields (set/reset per request)
    this.raw = null;
    this.method = "";
    this.url = "";
    this.headers = Object.create(null);

    // Per-request state
    // this.body = undefined;
    // this.params = null;
    // this.user = null;

    // this.app = null;
    // this.session = null;

        // Per-request state
    this.body = undefined;
    this.params = null;
    this.user = null;
    this._auth = null;
    this.authContext = null;
    this.authManager = null;
    this.guard = null;
    this.id = null;
    this.route = null;
    this.routeName = null;
    this.clientIp = null;
    this.ips = null;
    this.protocol = null;
    this.hostname = null;
    this._secure = null;
    this.aborted = false;
    this.abortReason = null;
    this._abortController = null;

    this.app = null;
    this.session = null;


    // Caches
    this._path = null;
    this._queryParsed = false;

    if (rawReq) this._reset(rawReq);
  }

  _reset(rawReq) {
    if (this.authContext && typeof this.authContext.close === 'function') {
      try { this.authContext.close(rawReq ? 'request-reused' : 'request-released'); } catch {}
    }
    this.raw = rawReq;
    this.method = rawReq ? rawReq.method : "";
    this.url = rawReq ? rawReq.url : "";
       this.headers = rawReq ? (rawReq.headers || {}) : Object.create(null);

    this.body = undefined;
    this.params = null;
    this.user = null;
    this._auth = null;
    this.authContext = null;
    this.authManager = null;
    this.guard = null;
    this.id = null;
    this.route = null;
    this.routeName = null;
    this.clientIp = null;
    this.ips = null;
    this.protocol = null;
    this.hostname = null;
    this._secure = null;
    this.aborted = false;
    this.abortReason = null;
    this._abortController = null;

    this.app = null;
    this.session = null;


    this._path = null;

    // Clear query object if we ever parsed it
    if (this._queryParsed) {
      const q = this.query;
      for (const k in q) delete q[k];
    }
    this._queryParsed = false;

    return this;
  }

  _markAborted(reason = null) {
    if (this.aborted) return this;
    this.aborted = true;
    this.abortReason = reason || null;
    try { this._abortController?.abort?.(this.abortReason); } catch {}
    return this;
  }

  get signal() {
    if (!this._abortController) {
      this._abortController = new AbortController();
      if (this.aborted) {
        try { this._abortController.abort(this.abortReason); } catch {}
      }
    }
    return this._abortController.signal;
  }

  isAborted() {
    return this.aborted === true || this.raw?.aborted === true || this.raw?.destroyed === true;
  }

  throwIfAborted() {
    if (!this.isAborted()) return this;
    if (this.abortReason instanceof Error) throw this.abortReason;
    const error = new Error('Request was aborted');
    error.name = 'ClientAbortError';
    error.code = 'HTTP_CLIENT_ABORTED';
    error.status = 499;
    throw error;
  }

  static capture(rawReq) {
    const req = REQ_POOL.pop();
    if (req) return req._reset(rawReq);
    return new Request(rawReq);
  }

  static release(req) {
    if (!req) return;
    req._reset(null);
    if (REQ_POOL.length < REQ_POOL_MAX) REQ_POOL.push(req);
  }

  static macro(name, fn) {
    if (!name || typeof fn !== 'function') throw new Error('Request.macro(name, fn) requires a function');
    const key = String(name);
    REQ_MACROS.set(key, fn);
    Object.defineProperty(this.prototype, key, {
      configurable: true,
      writable: true,
      value: function requestMacro(...args) {
        return fn.apply(this, args);
      },
    });
    return this;
  }

  static hasMacro(name) {
    return REQ_MACROS.has(String(name));
  }

  static flushMacros() {
    for (const key of REQ_MACROS.keys()) delete this.prototype[key];
    REQ_MACROS.clear();
    return this;
  }

  /**
   * Fast path extraction:
   * "/users/1?x=2" -> "/users/1"
   */
  path() {
    let p = this._path;
    if (p !== null) return p;

    const url = this.url || '/';
    const q = url.indexOf('?');
    p = (q === -1) ? url : url.slice(0, q);
    this._path = p;
    return p;
  }

    // Express-like convenience (does not override existing `path()` method)
    get pathname() {
        return this.path();
    }



  _ensureQueryParsed() {
    if (this._queryParsed) return;
    this._queryParsed = true;

    const url = this.url || '';
    const q = url.indexOf('?');
    if (q === -1 || q === url.length - 1) return;

    const qs = url.slice(q + 1);
    const out = this.query;

    // Minimal query parser: key=value&key2=value2
    for (let i = 0; i < qs.length; ) {
      let start = i;
      let eq = -1;

      while (i < qs.length) {
        const c = qs.charCodeAt(i);
        if (c === EQ && eq === -1) eq = i;
        if (c === AMP) break;
        i++;
      }

      const end = i;
      if (i < qs.length && qs.charCodeAt(i) === AMP) i++;

      if (end === start) continue;

      let key, val;
      if (eq === -1) {
        key = qs.slice(start, end);
        val = '';
      } else {
        key = qs.slice(start, eq);
        val = qs.slice(eq + 1, end);
      }

      key = decodeQS(key);
      val = decodeQS(val);

      // If duplicate keys exist, last one wins (fast + predictable)
      out[key] = val;
    }
  }

  validate(rules) {
    const validator = new SchemaValidator(rules);
    const result = validator.validate(this.body || {});

    if (!result.isValid && this.session) {
      this.session.flash('errors', result.errors);
      this.session.flash('old', this.body || {});
    }

    return result;
  }

  input(key, defaultValue = null) {
    const params = this.params;
    if (params && key in params) return params[key];

    this._ensureQueryParsed();
    if (key in this.query) return this.query[key];

    const body = this.body;
    if (body && key in body) return body[key];

    return defaultValue;
  }

  all() {
    this._ensureQueryParsed();

    const out = Object.create(null);
    const q = this.query;
    for (const k in q) out[k] = q[k];

    const b = this.body;
    if (b && typeof b === 'object') {
      for (const k in b) out[k] = b[k];
    }

    const p = this.params;
    if (p && typeof p === 'object') {
      for (const k in p) out[k] = p[k];
    }

    return out;
  }

  only(keys = []) {
    const input = this.all();
    const out = Object.create(null);
    for (const key of Array.isArray(keys) ? keys : String(keys).split(',')) {
      const k = String(key).trim();
      if (k && k in input) out[k] = input[k];
    }
    return out;
  }

  except(keys = []) {
    const omit = new Set((Array.isArray(keys) ? keys : String(keys).split(',')).map((k) => String(k).trim()).filter(Boolean));
    const input = this.all();
    const out = Object.create(null);
    for (const k in input) if (!omit.has(k)) out[k] = input[k];
    return out;
  }

  boolean(key, defaultValue = false) {
    const value = this.input(key, defaultValue);
    if (value === true || value === false) return value;
    const s = String(value ?? '').toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(s)) return true;
    if (['0', 'false', 'no', 'off'].includes(s)) return false;
    return !!defaultValue;
  }

  integer(key, defaultValue = 0) {
    const n = Number.parseInt(this.input(key, defaultValue), 10);
    return Number.isFinite(n) ? n : defaultValue;
  }

  number(key, defaultValue = 0) {
    const n = Number(this.input(key, defaultValue));
    return Number.isFinite(n) ? n : defaultValue;
  }

  ip() {
    return this.clientIp || this.raw?.socket?.remoteAddress || null;
  }

  secure() {
    return this.isSecure();
  }

  isSecure() {
    return this._secure === true || this.protocol === 'https' || !!this.raw?.socket?.encrypted;
  }

  routeIs(pattern) {
    const name = this.routeName || this.route?.name || '';
    if (!pattern) return !!name;
    const escaped = String(pattern)
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    return new RegExp('^' + escaped + '$').test(name);
  }

  routeParam(key, defaultValue = null) {
    return this.params && key in this.params ? this.params[key] : defaultValue;
  }

  header(key, defaultValue = null) {
    const k = key.toLowerCase();
    return this.headers[k] || defaultValue;
  }

    // Express-like alias
    get(key, defaultValue = null) {
        return this.header(key, defaultValue);
    }



    get auth() {
    return this._auth;
  }

  set auth(guard) {
    this._auth = guard || null;

    // Laravel-ish DX:
    // once req.auth.user() resolves, req.user is populated automatically.
    if (guard) mirrorGuardUserToRequestUser(this, guard);
  }

  /** Resolve the current user through the canonical request Auth context. */
  async authUser(guard = null) {
    if (this.authContext && typeof this.authContext.user === 'function') {
      return await this.authContext.user(guard);
    }
    if (guard && this.authManager?.guard) {
      return await this.authManager.guard(guard, { req: this, session: this.session }).user();
    }
    if (this.user !== undefined && this.user !== null) return this.user;
    if (typeof this.auth?.user === 'function') return await this.auth.user();
    return null;
  }

  async authId(guard = null) {
    if (this.authContext && typeof this.authContext.id === 'function') return await this.authContext.id(guard);
    const user = await this.authUser(guard);
    if (!user) return null;
    if (typeof user.getAuthIdentifier === 'function') return user.getAuthIdentifier();
    return user.id ?? user._id ?? user.sub ?? null;
  }

  async authCheck(guard = null) {
    if (this.authContext && typeof this.authContext.check === 'function') return await this.authContext.check(guard);
    return (await this.authUser(guard)) !== null;
  }

  async guest(guard = null) {
    return !(await this.authCheck(guard));
  }

  authHasUser(guard = null) {
    if (this.authContext && typeof this.authContext.hasUser === 'function') return this.authContext.hasUser(guard);
    return this.user !== undefined && this.user !== null;
  }

  async viaRemember(guard = null) {
    if (this.authContext && typeof this.authContext.viaRemember === 'function') {
      await this.authContext.user?.(guard);
      return this.authContext.viaRemember(guard);
    }
    if (typeof this.auth?.viaRemember === 'function') return !!this.auth.viaRemember();
    return false;
  }

  async can(ability, ...args) {
    if (this.authContext && typeof this.authContext.can === 'function') return await this.authContext.can(ability, ...args);
    const user = await this.authUser();
    const gate = safeResolveRequestService(this.app, 'access', 'access.manager', 'gate') || this.authManager?.gate?.();
    if (gate && typeof gate.can === 'function') return !!(await gate.can(user, ability, ...args));
    if (gate && typeof gate.allows === 'function') return !!(await gate.allows(ability, user, ...args));
    return false;
  }

  async cannot(ability, ...args) {
    return !(await this.can(ability, ...args));
  }

  async authorize(ability, ...args) {
    if (this.authContext && typeof this.authContext.authorize === 'function') {
      return await this.authContext.authorize(ability, ...args);
    }
    const user = await this.authUser();
    const gate = safeResolveRequestService(this.app, 'access', 'access.manager', 'gate') || this.authManager?.gate?.();
    if (gate && typeof gate.authorize === 'function') {
      try { return await gate.authorize(user, ability, ...args); }
      catch (error) {
        // RawNode Auth Gate uses (ability, user, ...args).
        return await gate.authorize(ability, user, ...args);
      }
    }
    const error = new Error('Authorization service is unavailable.');
    error.code = 'AUTHORIZATION_SERVICE_UNAVAILABLE';
    error.status = 500;
    throw error;
  }

  async authSnapshot(options = {}) {
    if (this.authContext && typeof this.authContext.snapshot === 'function') {
      return await this.authContext.snapshot(options);
    }
    const user = await this.authUser(options.guard || null);
    return Object.freeze({
      guard: options.guard || this.guard || null,
      check: !!user,
      guest: !user,
      id: await this.authId(options.guard || null),
      user,
      viaRemember: typeof this.auth?.viaRemember === 'function' ? !!this.auth.viaRemember() : false,
      resolved: true,
    });
  }


  bearerToken() {
    const header = this.header('authorization');
    if (header && header.startsWith('Bearer ')) return header.substring(7);
    return null;
  }

  wantsJson() {
    const accept = this.header('accept');
    return accept && (accept.includes('/json') || accept.includes('+json'));
  }
}
