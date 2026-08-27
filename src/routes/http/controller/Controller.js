'use strict';
// src/routes/http/controller/Controller.js

import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { performance } from 'node:perf_hooks';

import validator from '#validator';

const {SchemaValidator} = validator

import {
  HttpException,
  BadRequestException,
  ValidationException,
  AuthenticationException,
  AuthorizationException,
  NotFoundException,
  MethodNotAllowedException,
  TooManyRequestsException,
  ThrottleException,
  PayloadTooLargeException,
} from '../exceptions/HttpException.js';

export {
  HttpException,
  BadRequestException,
  ValidationException,
  AuthenticationException,
  AuthorizationException,
  NotFoundException,
  MethodNotAllowedException,
  TooManyRequestsException,
  ThrottleException,
  PayloadTooLargeException,
};

const ACTION_RESULT = Symbol.for('rawnode.http.controller.result');
const SENSITIVE_INPUT = /password|passwd|pwd|secret|token|authorization|cookie|key|signature|session|csrf|pepper|private/i;
const SAFE_REDIRECT_PROTOCOLS = new Set(['http:', 'https:']);
const CONTROLLER_MACROS = new Map();

/**
 * Backward-compatible application-level HTTP error.
 *
 * New code should prefer the framework-native exception classes exported above,
 * but this preserves the former `new HttpError(status, message, details)` shape.
 */
export class HttpError extends HttpException {
  constructor(statusCode = 500, message = 'Error', details = null, options = {}) {
    super(statusCode, message, {
      ...normalizeExceptionOptions(options),
      details: options?.details ?? details,
    });
  }
}

/**
 * Backward-compatible validation error alias.
 */
export class ValidationError extends ValidationException {
  constructor(errors = {}, message = 'Validation failed', details = null, options = {}) {
    super(errors || {}, message, {
      ...normalizeExceptionOptions(options),
      details: options?.details ?? details ?? errors ?? {},
    });
  }
}

/**
 * Immutable action-result descriptor.
 *
 * Controllers may return these instead of mutating the response directly:
 *
 *   return this.viewResult('users.index', { users });
 *   return this.jsonResult({ users });
 *   return this.redirectResult('/users');
 */
export class ControllerResult {
  constructor(type, payload = null, options = {}) {
    this[ACTION_RESULT] = true;
    this.type = String(type || 'send');
    this.payload = payload;
    this.options = Object.freeze({ ...(options || {}) });
    Object.freeze(this);
  }

  static is(value) {
    return !!value && value[ACTION_RESULT] === true;
  }
}

function normalizeExceptionOptions(options) {
  return options && typeof options === 'object' && !Array.isArray(options) ? options : {};
}

function isPromise(value) {
  return value !== null
    && (typeof value === 'object' || typeof value === 'function')
    && typeof value.then === 'function';
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isReadable(value) {
  return !!value && typeof value.pipe === 'function' && typeof value.on === 'function';
}

function isAsyncIterable(value) {
  return !!value && typeof value[Symbol.asyncIterator] === 'function';
}

function rawResponseOf(res) {
  if (!res) return null;
  if ('raw' in Object(res)) {
    const raw = res.raw;
    return raw && typeof raw.end === 'function' ? raw : null;
  }
  return typeof res.end === 'function' ? res : null;
}

function responseEnded(res) {
  if (!res) return true;
  if (typeof res.isWritable === 'function' && !res.isWritable()) return true;

  const raw = rawResponseOf(res);
  return !raw || !!(
    res.headersSent
    || raw.headersSent
    || raw.writableEnded
    || raw.writableFinished
    || raw.destroyed
    || raw.closed
  );
}

function toSet(value) {
  if (value == null || value === false) return null;
  const values = Array.isArray(value) ? value : [value];
  const set = new Set();

  for (const item of values) {
    if (item == null) continue;
    const normalized = String(item).trim();
    if (normalized) set.add(normalized);
  }

  return set.size ? set : null;
}

function flatten(value) {
  const output = [];
  const stack = Array.isArray(value) ? value.slice() : [value];

  while (stack.length) {
    const item = stack.shift();
    if (Array.isArray(item)) stack.unshift(...item);
    else if (item != null) output.push(item);
  }

  return output;
}

function normalizeKeys(keys) {
  if (Array.isArray(keys)) return keys.map(String).map((key) => key.trim()).filter(Boolean);
  return String(keys || '').split(',').map((key) => key.trim()).filter(Boolean);
}

function cloneRecord(value) {
  const out = Object.create(null);
  if (!value || typeof value !== 'object') return out;
  for (const [key, item] of Object.entries(value)) out[key] = item;
  return out;
}

function redactSensitiveInput(value, extra = []) {
  if (!value || typeof value !== 'object') return value;
  const extraSet = new Set(normalizeKeys(extra));
  const out = Array.isArray(value) ? [] : Object.create(null);

  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE_INPUT.test(key) || extraSet.has(key)) continue;
    if (item && typeof item === 'object') out[key] = redactSensitiveInput(item, extra);
    else out[key] = item;
  }

  return out;
}

function applyHeaders(res, headers) {
  if (!headers || typeof headers !== 'object') return res;

  if (typeof res?.set === 'function') {
    res.set(headers);
    return res;
  }

  for (const [key, value] of Object.entries(headers)) {
    if (!key || value == null) continue;
    if (typeof res?.header === 'function') res.header(key, value);
    else if (typeof res?.setHeader === 'function') res.setHeader(key, value);
  }

  return res;
}

function invokeEventBus(bus, name, payload) {
  if (!bus || !name) return undefined;

  if (typeof bus.dispatch === 'function') return bus.dispatch(name, payload);
  if (typeof bus.emit === 'function') return bus.emit(name, payload);
  if (typeof bus.publish === 'function') return bus.publish(name, payload);
  return undefined;
}

function middlewareName(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'function') return value.name || '<anonymous middleware>';
  return value?.constructor?.name || '<middleware>';
}

function waitForCallbackLayer(raw, resolve) {
  if (!raw || typeof raw.once !== 'function') {
    resolve(undefined);
    return () => {};
  }

  let active = true;
  const done = () => {
    if (!active) return;
    active = false;
    cleanup();
    resolve(undefined);
  };
  const cleanup = () => {
    raw.removeListener?.('finish', done);
    raw.removeListener?.('close', done);
  };

  raw.once('finish', done);
  raw.once('close', done);
  return cleanup;
}

/**
 * Promise-returning Express-style middleware runner.
 *
 * It supports callback middleware, async middleware, error middleware, and
 * guards against `next()` being invoked more than once. Returning a Promise is
 * important because RawNode's abort-safe Response wrapper keeps its lease until
 * the controller pipeline settles.
 */
function runHandlerChain(handlers, req, res, terminalNext) {
  const stack = flatten(handlers);
  let cursor = -1;

  const dispatch = (index, error = null) => {
    if (index <= cursor) {
      return Promise.reject(new Error('Controller middleware called next() more than once'));
    }

    cursor = index;

    if (index >= stack.length) {
      if (typeof terminalNext === 'function') {
        try {
          return Promise.resolve(terminalNext(error || undefined));
        } catch (terminalError) {
          return Promise.reject(terminalError);
        }
      }
      return error ? Promise.reject(error) : Promise.resolve(undefined);
    }

    const fn = stack[index];

    if (error && fn.length !== 4) return dispatch(index + 1, error);
    if (!error && fn.length === 4) return dispatch(index + 1, null);

    return new Promise((resolve, reject) => {
      let nextCalled = false;
      let cleanupWait = () => {};

      const next = (nextError) => {
        if (nextCalled) {
          reject(new Error(`Controller middleware [${middlewareName(fn)}] called next() more than once`));
          return Promise.resolve(undefined);
        }

        nextCalled = true;
        cleanupWait();
        const downstream = dispatch(index + 1, nextError || null);
        downstream.then(resolve, reject);
        return downstream;
      };

      try {
        const expectedArity = error ? 4 : 3;
        const output = error
          ? fn(error, req, res, next)
          : fn(req, res, next);

        if (isPromise(output)) {
          Promise.resolve(output).then(
            (value) => {
              if (!nextCalled) resolve(value);
            },
            (layerError) => {
              if (nextCalled) reject(layerError);
              else next(layerError);
            },
          );
          return;
        }

        if (nextCalled) return;

        // A return value, a completed response, or a function that does not
        // declare `next` means this layer intentionally terminated the chain.
        if (output !== undefined || responseEnded(res) || fn.length < expectedArity) {
          resolve(output);
          return;
        }

        // Classic callback middleware may call next() asynchronously. Wait for
        // next(), response finish, or response close instead of releasing the
        // request/response wrapper early.
        cleanupWait = waitForCallbackLayer(rawResponseOf(res), resolve);
      } catch (layerError) {
        next(layerError);
      }
    });
  };

  return dispatch(0, null);
}

function serializeForEtag(value) {
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'string') return Buffer.from(value);
  if (value == null) return Buffer.from(String(value));

  const seen = new WeakSet();
  const json = JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') return item.toString();
    if (typeof item === 'function' || typeof item === 'symbol') return undefined;
    if (item && typeof item === 'object') {
      if (seen.has(item)) return undefined;
      seen.add(item);
    }
    return item;
  });

  return Buffer.from(json || '');
}

function matchEtag(header, etag) {
  const values = String(header || '').split(',').map((value) => value.trim());
  if (values.includes('*')) return true;
  const normalized = String(etag || '').replace(/^W\//, '');
  return values.some((value) => value.replace(/^W\//, '') === normalized);
}

function normalizeStatus(status, fallback = 200) {
  const value = Number(status);
  return Number.isInteger(value) && value >= 100 && value <= 599 ? value : fallback;
}

function normalizePaginationNumber(value, fallback, min, max) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function getHeader(req, name, fallback = null) {
  if (typeof req?.header === 'function') return req.header(name, fallback);
  return req?.headers?.[String(name).toLowerCase()] ?? fallback;
}

function isExternalUrl(target) {
  return /^[a-z][a-z\d+.-]*:/i.test(String(target || ''));
}

function requestOrigin(req) {
  const protocol = req?.protocol || (req?.isSecure?.() ? 'https' : 'http');
  const host = getHeader(req, 'host', null) || req?.hostname;
  return host ? `${protocol || 'http'}://${host}` : null;
}

/**
 * Production-grade base HTTP controller for RawNode.
 *
 * Concurrency rule:
 * RawNode may cache controller instances per route. Never place request-specific
 * state (request, response, user, tenant, session, etc.) on `this`. All mutable
 * state stored here is application-scoped or compiled metadata only.
 */
export default class Controller {
  /**
   * Declarative controller middleware.
   *
   * Child controllers may define:
   *
   * static controllerMiddleware = [
   *   'auth',
   *   { middleware: 'throttle:60,1m', only: ['store'] },
   * ];
   */
  static controllerMiddleware = [];

  /** Enable controller action lifecycle events only when explicitly requested. */
  static emitLifecycleEvents = false;

  /** Optional per-controller slow-action threshold. Zero disables warnings. */
  static slowActionMs = 0;

  constructor(app = null) {
    this.app = app || null;

    // Shared/singleton service cache only. Request-scoped services must be
    // resolved through resolve() inside the action and must never be cached here.
    this._sharedServices = new Map();

    this._controllerMiddleware = [];
    this._actionCache = new Map();
    this._bootPromise = null;

    this._registerStaticMiddleware();
  }

  // ==========================================================
  // Extensibility / application wiring
  // ==========================================================

  static macro(name, fn) {
    if (!name || typeof fn !== 'function') {
      throw new TypeError('Controller.macro(name, fn) requires a function');
    }

    const key = String(name);
    CONTROLLER_MACROS.set(key, fn);
    Object.defineProperty(this.prototype, key, {
      configurable: true,
      writable: true,
      value: function controllerMacro(...args) {
        return fn.apply(this, args);
      },
    });
    return this;
  }

  static hasMacro(name) {
    return CONTROLLER_MACROS.has(String(name));
  }

  static flushMacros() {
    for (const name of CONTROLLER_MACROS.keys()) delete this.prototype[name];
    CONTROLLER_MACROS.clear();
    return this;
  }

  /**
   * Called by the Router integration before every action.
   * The Application is stable across requests and is safe to keep on a cached
   * controller instance.
   */
  setApplication(app) {
    if (!app) return this;

    if (this.app && this.app !== app) {
      throw new Error(`${this.constructor.name} cannot be reused across different RawNode applications`);
    }

    this.app = app;
    return this;
  }

  _requireApp() {
    if (!this.app || typeof this.app.resolve !== 'function') {
      throw new Error(
        `${this.constructor.name} is not attached to a RawNode Application. `
        + 'Ensure Router controller dispatch calls __callAction() or setApplication().',
      );
    }
    return this.app;
  }

  // ==========================================================
  // Container / service helpers
  // ==========================================================

  resolve(key) {
    return this._requireApp().resolve(key);
  }

  tryResolve(key, fallback = null) {
    try {
      const value = this._requireApp().resolve(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  has(key) {
    try {
      return !!(
        this.app?.container?.has?.(key)
        || this.app?.has?.(key)
      );
    } catch {
      return false;
    }
  }

  /**
   * Resolve and cache an application-shared service.
   * Do not use this for request-, tenant-, session-, or transaction-scoped values.
   */
  service(key, fallback = null) {
    const normalized = String(key);
    if (this._sharedServices.has(normalized)) return this._sharedServices.get(normalized);

    const value = this.tryResolve(normalized, fallback);
    this._sharedServices.set(normalized, value);
    return value;
  }

  forgetService(key) {
    this._sharedServices.delete(String(key));
    return this;
  }

  router() {
    return this.service('router', null);
  }

  config(key = null, fallback = null) {
    const config = this.service('config', null);
    if (key == null) return config;
    if (!config) return fallback;

    if (typeof config.get === 'function') {
      try {
        const value = config.get(String(key));
        return value === undefined ? fallback : value;
      } catch {
        return fallback;
      }
    }

    let cursor = config;
    for (const part of String(key).split('.')) {
      if (!cursor || typeof cursor !== 'object' || !(part in cursor)) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  logger() {
    return this.service('logger', console);
  }

  events() {
    return this.service('events', this.tryResolve('event.bus', null));
  }

  cache() {
    return this.service('cache', null);
  }

  // ==========================================================
  // Request context / cancellation / diagnostics
  // ==========================================================

  requestId(req) {
    return req?.id
      || req?.context?.id
      || req?.context?.requestId
      || getHeader(req, 'x-request-id', null);
  }

  context(req, res = null, action = null) {
    return {
      app: req?.app || this.app,
      controller: this,
      controllerName: this.constructor.name,
      action: action == null ? null : String(action),
      req,
      res,
      requestId: this.requestId(req),
      route: req?.route || null,
      routeName: req?.routeName || req?.route?.name || null,
      user: req?.user || null,
      signal: req?.signal || null,
      startedAt: performance.now(),
    };
  }

  throwIfAborted(req) {
    if (typeof req?.throwIfAborted === 'function') req.throwIfAborted();
    if (req?.signal?.aborted) {
      const reason = req.signal.reason;
      if (reason instanceof Error) throw reason;
      const error = new Error('Request was aborted');
      error.name = 'ClientAbortError';
      error.code = 'HTTP_CLIENT_ABORTED';
      error.status = 499;
      throw error;
    }
    return this;
  }

  defer(res, work) {
    if (typeof res?.waitUntil === 'function') res.waitUntil(work);
    else if (isPromise(work)) Promise.resolve(work).catch(() => {});
    return work;
  }

  log(level, message, meta = {}, req = null) {
    const logger = this.logger() || console;
    const method = typeof logger?.[level] === 'function' ? logger[level].bind(logger) : logger?.log?.bind(logger);
    if (!method) return this;

    const details = {
      ...(meta && typeof meta === 'object' ? meta : { value: meta }),
      requestId: this.requestId(req) || meta?.requestId || null,
      controller: this.constructor.name,
    };

    try { method(message, details); }
    catch { try { method(message); } catch {} }
    return this;
  }

  dispatch(eventName, payload = {}, res = null) {
    try {
      const output = invokeEventBus(this.events(), eventName, payload);
      if (isPromise(output) && res) this.defer(res, output);
      return output;
    } catch (error) {
      this.log('error', `[Controller] event dispatch failed: ${eventName}`, { error: error?.message });
      return undefined;
    }
  }

  // ==========================================================
  // Framework-native errors / abort helpers
  // ==========================================================

  abort(statusCode = 500, message = '', details = null, options = {}) {
    throw new HttpException(statusCode, message, {
      ...normalizeExceptionOptions(options),
      details: options?.details ?? details,
    });
  }

  abortIf(condition, statusCode = 400, message = 'Bad Request', details = null, options = {}) {
    if (condition) this.abort(statusCode, message, details, options);
    return this;
  }

  abortUnless(condition, statusCode = 400, message = 'Bad Request', details = null, options = {}) {
    if (!condition) this.abort(statusCode, message, details, options);
    return this;
  }

  badRequest(message = 'Bad Request', details = null, options = {}) {
    throw new BadRequestException(message, { ...options, details: options.details ?? details });
  }

  unauthorized(message = 'Unauthenticated.', options = {}) {
    throw new AuthenticationException(message, options);
  }

  forbidden(message = 'This action is unauthorized.', details = null, options = {}) {
    throw new AuthorizationException(message, { ...options, details: options.details ?? details });
  }

  notFound(message = 'Not Found', details = null, options = {}) {
    throw new NotFoundException(message, { ...options, details: options.details ?? details });
  }

  conflict(message = 'Conflict', details = null, options = {}) {
    throw new HttpException(409, message, {
      code: 'HTTP_CONFLICT',
      ...options,
      details: options.details ?? details,
    });
  }

  gone(message = 'Gone', details = null, options = {}) {
    throw new HttpException(410, message, {
      code: 'HTTP_GONE',
      ...options,
      details: options.details ?? details,
    });
  }

  unprocessable(message = 'Unprocessable Entity', details = null, options = {}) {
    throw new HttpException(422, message, {
      code: 'HTTP_UNPROCESSABLE_ENTITY',
      ...options,
      details: options.details ?? details,
    });
  }

  tooManyRequests(retryAfter = null, message = 'Too Many Requests', options = {}) {
    throw new ThrottleException(retryAfter, message, options);
  }

  serviceUnavailable(message = 'Service Unavailable', details = null, options = {}) {
    throw new HttpException(503, message, {
      code: 'HTTP_SERVICE_UNAVAILABLE',
      ...options,
      details: options.details ?? details,
    });
  }

  // ==========================================================
  // Input helpers
  // ==========================================================

  input(req, key, fallback = null) {
    if (typeof req?.input === 'function') return req.input(key, fallback);
    return req?.body?.[key] ?? req?.query?.[key] ?? req?.params?.[key] ?? fallback;
  }

  all(req) {
    if (typeof req?.all === 'function') return req.all();
    return { ...(req?.query || {}), ...(req?.body || {}), ...(req?.params || {}) };
  }

  only(req, keys) {
    if (typeof req?.only === 'function') return req.only(keys);
    const input = this.all(req);
    const out = Object.create(null);
    for (const key of normalizeKeys(keys)) if (key in input) out[key] = input[key];
    return out;
  }

  except(req, keys) {
    if (typeof req?.except === 'function') return req.except(keys);
    const omit = new Set(normalizeKeys(keys));
    const out = Object.create(null);
    for (const [key, value] of Object.entries(this.all(req))) if (!omit.has(key)) out[key] = value;
    return out;
  }

  string(req, key, fallback = '') {
    const value = this.input(req, key, fallback);
    return value == null ? String(fallback ?? '') : String(value);
  }

  boolean(req, key, fallback = false) {
    if (typeof req?.boolean === 'function') return req.boolean(key, fallback);
    const value = this.input(req, key, fallback);
    if (value === true || value === false) return value;
    const normalized = String(value ?? '').trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return !!fallback;
  }

  integer(req, key, fallback = 0) {
    if (typeof req?.integer === 'function') return req.integer(key, fallback);
    const value = Number.parseInt(this.input(req, key, fallback), 10);
    return Number.isFinite(value) ? value : fallback;
  }

  number(req, key, fallback = 0) {
    if (typeof req?.number === 'function') return req.number(key, fallback);
    const value = Number(this.input(req, key, fallback));
    return Number.isFinite(value) ? value : fallback;
  }

  array(req, key, fallback = []) {
    const value = this.input(req, key, fallback);
    if (Array.isArray(value)) return value;
    if (value == null || value === '') return Array.isArray(fallback) ? fallback : [];
    return String(value).split(',').map((item) => item.trim()).filter(Boolean);
  }

  header(req, key, fallback = null) {
    return getHeader(req, key, fallback);
  }

  routeParam(req, key, fallback = null) {
    if (typeof req?.routeParam === 'function') return req.routeParam(key, fallback);
    return req?.params?.[key] ?? fallback;
  }

  bearerToken(req) {
    if (typeof req?.bearerToken === 'function') return req.bearerToken();
    const authorization = String(getHeader(req, 'authorization', ''));
    return authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
  }

  wantsJson(req) {
    if (typeof req?.wantsJson === 'function') return !!req.wantsJson();
    const accept = String(getHeader(req, 'accept', ''));
    const xhr = String(getHeader(req, 'x-requested-with', '')).toLowerCase() === 'xmlhttprequest';
    return xhr || accept.includes('/json') || accept.includes('+json');
  }

  pagination(req, options = {}) {
    const pageKey = options.pageKey || 'page';
    const perPageKey = options.perPageKey || 'perPage';
    const defaultPerPage = normalizePaginationNumber(options.defaultPerPage ?? 25, 25, 1, 100_000);
    const maxPerPage = normalizePaginationNumber(options.maxPerPage ?? 100, 100, 1, 100_000);
    const page = normalizePaginationNumber(this.input(req, pageKey, 1), 1, 1, Number.MAX_SAFE_INTEGER);
    const perPage = normalizePaginationNumber(this.input(req, perPageKey, defaultPerPage), defaultPerPage, 1, maxPerPage);

    return {
      page,
      perPage,
      limit: perPage,
      offset: (page - 1) * perPage,
      skip: (page - 1) * perPage,
    };
  }

  // ==========================================================
  // Validation
  // ==========================================================

  _validationPayload(req, options = {}) {
    const source = options.source || options.data || 'body';

    if (typeof source === 'function') return source(req);
    if (source && typeof source === 'object' && !Array.isArray(source)) return source;
    if (source === 'all') return this.all(req);
    if (source === 'query') {
      if (typeof req?._ensureQueryParsed === 'function') req._ensureQueryParsed();
      return cloneRecord(req?.query);
    }
    if (source === 'params') return cloneRecord(req?.params);
    return req?.body && typeof req.body === 'object' ? req.body : Object.create(null);
  }

  _flashValidation(req, result, payload, options = {}) {
    if (options.flash === false || !req?.session || result?.isValid) return;

    try { req.session.flash('errors', result?.errors || {}); } catch {}
    try {
      req.session.flash(
        'old',
        redactSensitiveInput(payload || {}, options.sensitive || options.dontFlash || []),
      );
    } catch {}
  }

  validate(req, rules = {}, options = {}) {
    this.throwIfAborted(req);
    const payload = this._validationPayload(req, options);
    const validator = options.validator || new SchemaValidator(rules || {});
    const result = validator.validate(payload || {});

    if (isPromise(result)) {
      return Promise.resolve(result).then((resolved) => {
        this._flashValidation(req, resolved, payload, options);
        return resolved;
      });
    }

    this._flashValidation(req, result, payload, options);
    return result;
  }

  validated(req, rules = {}, options = {}) {
    const result = this.validate(req, rules, options);
    const unwrap = (resolved) => {
      if (resolved?.isValid) {
        return resolved.sanitizedData !== undefined
          ? resolved.sanitizedData
          : this._validationPayload(req, options);
      }
      throw new ValidationException(
        resolved?.errors || {},
        options.message || 'The given data was invalid.',
        { details: resolved?.errors || {} },
      );
    };

    return isPromise(result) ? Promise.resolve(result).then(unwrap) : unwrap(result);
  }

  validateOrFail(req, rules = {}, options = {}) {
    return this.validated(req, rules, options);
  }

  async validateOrRespond(req, res, rules = {}, options = {}) {
    const result = await this.validate(req, rules, options);
    if (result?.isValid) {
      return result.sanitizedData !== undefined
        ? result.sanitizedData
        : this._validationPayload(req, options);
    }

    const errors = result?.errors || {};
    if (this.wantsJson(req)) {
      if (options.problem === true && typeof res?.problem === 'function') {
        res.problem(new ValidationException(errors, options.message || 'The given data was invalid.'));
      } else {
        this.json(res, {
          message: options.message || 'The given data was invalid.',
          errors,
        }, 422);
      }
      return null;
    }

    this.back(req, res, options.redirectStatus || 302, options.fallback || '/');
    return null;
  }

  // ==========================================================
  // Authentication / authorization
  // ==========================================================

  guard(req) {
    return req?.auth || null;
  }

  user(req) {
    return req?.user || null;
  }

  async userOrFail(req, message = 'Unauthenticated.') {
    let user = this.user(req);
    if (!user && typeof this.guard(req)?.user === 'function') user = await this.guard(req).user();
    if (!user) this.unauthorized(message);
    return user;
  }

  authenticated(req) {
    return !!this.user(req);
  }

  guest(req) {
    return !this.authenticated(req);
  }

  async can(req, ability, ...args) {
    const guard = this.guard(req);
    if (!guard) return false;

    if (typeof guard.can === 'function') return !!(await guard.can(ability, ...args));
    if (typeof guard.allows === 'function') return !!(await guard.allows(ability, ...args));
    if (typeof guard.authorize === 'function') {
      try {
        const result = await guard.authorize(ability, ...args);
        return result !== false;
      } catch {
        return false;
      }
    }

    return false;
  }

  async cannot(req, ability, ...args) {
    return !(await this.can(req, ability, ...args));
  }

  async authorize(req, ability, ...args) {
    await this.userOrFail(req);
    if (!(await this.can(req, ability, ...args))) {
      this.forbidden('This action is unauthorized.', { ability });
    }
    return true;
  }

  async authorizeAny(req, abilities, ...args) {
    await this.userOrFail(req);
    for (const ability of flatten(abilities)) {
      if (await this.can(req, ability, ...args)) return true;
    }
    this.forbidden('This action is unauthorized.', { abilities: flatten(abilities) });
  }

  async authorizeAll(req, abilities, ...args) {
    await this.userOrFail(req);
    for (const ability of flatten(abilities)) {
      if (!(await this.can(req, ability, ...args))) {
        this.forbidden('This action is unauthorized.', { ability });
      }
    }
    return true;
  }

  // ==========================================================
  // Route / model helpers
  // ==========================================================

  routeUrl(name, params = null, query = null) {
    const router = this.router();
    if (!router || typeof router.url !== 'function') {
      throw new Error('Router.url() is not available');
    }
    return router.url(name, params || Object.create(null), query || null);
  }

  async bindModel(req, paramName, ModelClass, options = {}) {
    this.throwIfAborted(req);

    const param = String(paramName || 'id');
    const value = this.routeParam(req, param, undefined);
    if (value == null || value === '') this.notFound(options.message || 'Not Found');

    const field = String(options.field || options.routeKey || '_id');
    let document = null;

    if (typeof options.resolve === 'function') {
      document = await options.resolve(value, { req, Model: ModelClass, field, controller: this });
    } else if (typeof ModelClass?.resolveRouteBinding === 'function') {
      document = await ModelClass.resolveRouteBinding(value, field, options);
    } else if (typeof ModelClass?.findOrFail === 'function' && (field === '_id' || field === 'id')) {
      document = await ModelClass.findOrFail(value, options);
    } else if (typeof ModelClass?.findById === 'function' && (field === '_id' || field === 'id')) {
      document = await ModelClass.findById(value, options);
    } else if (typeof ModelClass?.findOne === 'function') {
      document = await ModelClass.findOne({ [field]: value }, options);
    } else {
      throw new TypeError(
        `${ModelClass?.name || 'Model'} must expose resolveRouteBinding(), findOrFail(), findById(), or findOne()`,
      );
    }

    this.throwIfAborted(req);
    if (!document && options.required !== false) {
      this.notFound(options.message || `${ModelClass?.name || 'Resource'} not found`, {
        parameter: param,
        field,
        value,
      });
    }

    if (document) {
      const key = String(
        options.as
        || ModelClass?.routeBindingName
        || ModelClass?.name?.replace(/Model$/, '').toLowerCase()
        || param,
      );
      if (!req.models || typeof req.models !== 'object') req.models = Object.create(null);
      req.models[key] = document;
      if (options.assign === true && req.params) req.params[param] = document;
    }

    return document;
  }

  // ==========================================================
  // Response helpers
  // ==========================================================

  withHeaders(res, headers) {
    return applyHeaders(res, headers);
  }

  ok(res, body = '', status = 200, headers = null) {
    applyHeaders(res, headers);
    return res.status(normalizeStatus(status, 200)).send(body);
  }

  json(res, data, status = 200, headers = null) {
    applyHeaders(res, headers);
    return res.status(normalizeStatus(status, 200)).json(data);
  }

  success(res, data = null, options = {}) {
    const body = {
      success: true,
      data,
    };
    if (options.message != null) body.message = options.message;
    if (options.meta != null) body.meta = options.meta;
    return this.json(res, body, options.status || 200, options.headers);
  }

  collection(res, data = [], options = {}) {
    const body = {
      data: Array.isArray(data) ? data : [],
      meta: {
        ...(options.meta || {}),
      },
    };
    if (options.links) body.links = options.links;
    return this.json(res, body, options.status || 200, options.headers);
  }

  paginated(res, data, pagination = {}, options = {}) {
    const page = Number(pagination.page || 1);
    const perPage = Number(pagination.perPage || pagination.limit || 0);
    const total = Number(pagination.total || 0);
    const lastPage = perPage > 0 ? Math.max(1, Math.ceil(total / perPage)) : 1;

    return this.collection(res, data, {
      ...options,
      meta: {
        page,
        perPage,
        total,
        lastPage,
        from: total === 0 ? 0 : ((page - 1) * perPage) + 1,
        to: total === 0 ? 0 : Math.min(total, page * perPage),
        ...(options.meta || {}),
      },
    });
  }

  created(res, data = null, location = null, headers = null) {
    applyHeaders(res, headers);
    if (location) res.location?.(location) || res.header?.('Location', location);
    if (typeof res.created === 'function') return res.created(data);
    return data == null ? res.status(201).end() : res.status(201).json(data);
  }

  accepted(res, data = null, headers = null) {
    applyHeaders(res, headers);
    if (typeof res.accepted === 'function') return res.accepted(data);
    return data == null ? res.status(202).end() : res.status(202).json(data);
  }

  noContent(res, headers = null) {
    applyHeaders(res, headers);
    if (typeof res.noContent === 'function') return res.noContent();
    return res.status(204).end();
  }

  problem(res, error, status = null, headers = null) {
    applyHeaders(res, headers);
    if (typeof res.problem === 'function') return res.problem(error, status);
    const exception = error instanceof HttpException
      ? error
      : new HttpException(status || error?.status || error?.statusCode || 500, error?.message || String(error));
    return this.json(res, exception.toProblem({ instance: res?.req?.url }), exception.status, {
      'Content-Type': 'application/problem+json; charset=utf-8',
    });
  }

  view(res, viewName, data = {}, status = 200, headers = null) {
    applyHeaders(res, headers);
    return res.status(normalizeStatus(status, 200)).render(viewName, data);
  }

  markdown(res, viewName, data = {}, options = {}, status = 200) {
    return res.status(normalizeStatus(status, 200)).markdown(viewName, data, options);
  }

  docs(res, viewName, data = {}, options = {}, status = 200) {
    return res.status(normalizeStatus(status, 200)).docs(viewName, data, options);
  }

  redirect(res, url, status = 302, headers = null) {
    const target = String(url || '/');
    applyHeaders(res, headers);
    res.status(normalizeStatus(status, 302));
    if (typeof res.location === 'function') res.location(target);
    else res.header('Location', target);
    return res.end('');
  }

  isSafeRedirect(req, url, options = {}) {
    const target = String(url || '').trim();
    if (!target) return false;
    if (target.startsWith('/') && !target.startsWith('//')) return true;
    if (!isExternalUrl(target)) return !target.startsWith('//');
    if (options.allowExternal === true) return true;

    try {
      const parsed = new URL(target);
      if (!SAFE_REDIRECT_PROTOCOLS.has(parsed.protocol)) return false;
      const origin = requestOrigin(req);
      return !!origin && parsed.origin === new URL(origin).origin;
    } catch {
      return false;
    }
  }

  safeRedirect(req, res, url, status = 302, fallback = '/', options = {}) {
    const target = this.isSafeRedirect(req, url, options) ? url : fallback;
    return this.redirect(res, target, status, options.headers);
  }

  back(req, res, status = 302, fallback = '/', options = {}) {
    const referrer = getHeader(req, 'referer', getHeader(req, 'referrer', fallback));
    return this.safeRedirect(req, res, referrer || fallback, status, fallback, options);
  }

  stream(res, readable, options = {}) {
    if (!isReadable(readable) && isAsyncIterable(readable)) readable = Readable.from(readable);
    if (!isReadable(readable)) throw new TypeError('stream() requires a Readable stream or async iterable');
    return res.stream(readable, options);
  }

  download(res, filePath, fileName = null, options = {}) {
    return res.download(filePath, fileName, options);
  }

  cookie(res, name, value, options = {}) {
    return res.cookie(name, value, options);
  }

  clearCookie(res, name, options = {}) {
    return res.clearCookie(name, options);
  }

  noStore(res) {
    res.cacheControl?.('private, no-store, max-age=0');
    res.header?.('Pragma', 'no-cache');
    res.header?.('Expires', '0');
    return res;
  }

  privateCache(res, maxAge = 0, options = {}) {
    return res.cacheControl?.({
      private: true,
      maxAge: Math.max(0, Number(maxAge) || 0),
      mustRevalidate: options.mustRevalidate === true,
      staleWhileRevalidate: options.staleWhileRevalidate,
    }) || res;
  }

  publicCache(res, maxAge = 60, options = {}) {
    return res.cacheControl?.({
      public: true,
      maxAge: Math.max(0, Number(maxAge) || 0),
      immutable: options.immutable === true,
      staleWhileRevalidate: options.staleWhileRevalidate,
      staleIfError: options.staleIfError,
    }) || res;
  }

  etag(value, options = {}) {
    const algorithm = options.algorithm || 'sha256';
    const digest = createHash(algorithm).update(serializeForEtag(value)).digest('base64url');
    return `${options.weak === false ? '' : 'W/'}"${digest}"`;
  }

  conditional(req, res, body, options = {}) {
    const tag = options.etag === false
      ? null
      : (typeof options.etag === 'string' ? options.etag : this.etag(body, options));

    if (tag) res.etag?.(tag);
    if (options.lastModified) res.header?.('Last-Modified', new Date(options.lastModified).toUTCString());
    if (options.cacheControl) res.cacheControl?.(options.cacheControl);

    if (tag && matchEtag(getHeader(req, 'if-none-match', ''), tag)) {
      return res.status(304).end();
    }

    if (!tag && options.lastModified) {
      const since = Date.parse(getHeader(req, 'if-modified-since', ''));
      const modified = new Date(options.lastModified).getTime();
      if (Number.isFinite(since) && Number.isFinite(modified) && modified <= since) {
        return res.status(304).end();
      }
    }

    if (options.type) res.type?.(options.type);
    return res.status(normalizeStatus(options.status, 200)).send(body);
  }

  // ==========================================================
  // Returnable action result descriptors
  // ==========================================================

  result(type, payload = null, options = {}) {
    return new ControllerResult(type, payload, options);
  }

  sendResult(body, status = 200, headers = null) {
    return this.result('send', body, { status, headers });
  }

  jsonResult(data, status = 200, headers = null) {
    return this.result('json', data, { status, headers });
  }

  viewResult(viewName, data = {}, status = 200, headers = null) {
    return this.result('view', { viewName, data }, { status, headers });
  }

  redirectResult(url, status = 302, headers = null) {
    return this.result('redirect', url, { status, headers });
  }

  noContentResult(headers = null) {
    return this.result('noContent', null, { headers });
  }

  problemResult(error, status = null, headers = null) {
    return this.result('problem', error, { status, headers });
  }

  streamResult(readable, options = {}) {
    return this.result('stream', readable, options);
  }

  downloadResult(filePath, fileName = null, options = {}) {
    return this.result('download', { filePath, fileName }, options);
  }

  async _respondWithResult(req, res, value) {
    if (value === undefined || value === res || value === res?.raw || responseEnded(res)) return value;
    if (value instanceof Error) throw value;

    if (ControllerResult.is(value)) {
      const { type, payload, options } = value;
      switch (type) {
        case 'json': return this.json(res, payload, options.status, options.headers);
        case 'view': return this.view(res, payload.viewName, payload.data, options.status, options.headers);
        case 'redirect': return this.redirect(res, payload, options.status, options.headers);
        case 'noContent': return this.noContent(res, options.headers);
        case 'problem': return this.problem(res, payload, options.status, options.headers);
        case 'stream': return this.stream(res, payload, options);
        case 'download': return this.download(res, payload.filePath, payload.fileName, options);
        case 'send':
        default:
          applyHeaders(res, options.headers);
          return res.status(normalizeStatus(options.status, 200)).send(payload);
      }
    }

    if (isReadable(value) || isAsyncIterable(value)) return this.stream(res, value);
    if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') {
      return res.send(String(value));
    }

    return res.send(value);
  }

  // ==========================================================
  // Controller middleware + action lifecycle
  // ==========================================================

  _registerStaticMiddleware() {
    const declarations = this.constructor.controllerMiddleware?.length
      ? this.constructor.controllerMiddleware
      : (this.constructor.middleware || []);
    for (const declaration of flatten(declarations || [])) {
      if (isPlainObject(declaration) && ('middleware' in declaration || 'use' in declaration)) {
        this.middleware(declaration.middleware ?? declaration.use, declaration);
      } else {
        this.middleware(declaration);
      }
    }
  }

  middleware(middleware, options = {}) {
    const list = flatten(middleware);
    if (!list.length) return this;

    this._controllerMiddleware.push({
      list,
      only: toSet(options.only),
      except: toSet(options.except),
    });

    this._actionCache.clear();
    return this;
  }

  withoutMiddleware(middleware, options = {}) {
    const blocked = new Set(flatten(middleware).map((item) => middlewareName(item)));
    if (!blocked.size) return this;

    const only = toSet(options.only);
    const except = toSet(options.except);

    this._controllerMiddleware = this._controllerMiddleware.map((entry) => ({
      ...entry,
      list: entry.list.filter((item) => {
        if (!blocked.has(middlewareName(item))) return true;
        // Action-scoped removal is represented as an exclusion entry rather than
        // mutating unrelated action pipelines.
        return !!only || !!except;
      }),
    }));

    if (only || except) {
      this._controllerMiddleware.push({
        list: [],
        only,
        except,
        remove: blocked,
      });
    }

    this._actionCache.clear();
    return this;
  }

  async boot() {}

  async beforeAction(_context) {}

  async afterAction(_context, result) {
    return result;
  }

  async onActionError(error, _context) {
    throw error;
  }

  async _ensureBooted() {
    if (!this._bootPromise) {
      this._bootPromise = Promise.resolve().then(() => this.boot());
    }
    return this._bootPromise;
  }

  _resolveMiddlewareRef(ref) {
    const router = this.router();
    let middleware = ref;

    if (typeof ref === 'string') {
      if (typeof router?._resolveMiddlewareRef === 'function') {
        middleware = router._resolveMiddlewareRef(ref);
      } else {
        middleware = router?.middlewareMap?.[ref];
        if (!middleware) throw new Error(`Unknown middleware alias: ${ref}`);
      }
    }

    if (typeof middleware === 'function'
      && middleware.prototype
      && typeof middleware.prototype.handle === 'function') {
      middleware = new middleware(this.app);
    }

    if (middleware && typeof middleware.handle === 'function') {
      return middleware.handle.bind(middleware);
    }

    if (typeof middleware === 'function') return middleware;
    throw new TypeError(`Invalid middleware [${middlewareName(ref)}] on ${this.constructor.name}`);
  }

  _middlewareForAction(actionName) {
    const selected = [];
    const removed = new Set();

    for (const entry of this._controllerMiddleware) {
      if (entry.only && !entry.only.has(actionName)) continue;
      if (entry.except && entry.except.has(actionName)) continue;

      if (entry.remove) {
        for (const name of entry.remove) removed.add(name);
        continue;
      }

      for (const ref of entry.list || []) selected.push(ref);
    }

    return selected
      .filter((ref) => !removed.has(middlewareName(ref)))
      .map((ref) => this._resolveMiddlewareRef(ref));
  }

  async __callAction(action, req, res, next) {
    const actionName = String(action || '');
    this.setApplication(req?.app || res?.app || this.app);
    await this._ensureBooted();

    let compiled = this._actionCache.get(actionName);
    if (!compiled) {
      compiled = this.__compileAction(actionName);
      this._actionCache.set(actionName, compiled);
    }

    return compiled(req, res, next);
  }

  __compileAction(actionName) {
    if (!actionName || typeof this[actionName] !== 'function') {
      throw new Error(`Controller action not found: ${this.constructor.name}.${actionName}()`);
    }

    const middleware = this._middlewareForAction(actionName);

    const actionHandler = async (req, res, next) => {
      this.throwIfAborted(req);
      const context = this.context(req, res, actionName);
      const emitLifecycle = this.constructor.emitLifecycleEvents === true;
      const slowThreshold = Number(this.constructor.slowActionMs || this.config('http.controllers.slowActionMs', 0) || 0);

      if (emitLifecycle) {
        this.dispatch('http:controller:started', {
          controller: context.controllerName,
          action: actionName,
          requestId: context.requestId,
          routeName: context.routeName,
        }, res);
      }

      try {
        await this.beforeAction(context);
        this.throwIfAborted(req);

        let result = await this[actionName](req, res, next);
        this.throwIfAborted(req);
        result = await this.afterAction(context, result);

        if (!responseEnded(res)) await this._respondWithResult(req, res, result);

        const durationMs = performance.now() - context.startedAt;
        if (slowThreshold > 0 && durationMs >= slowThreshold) {
          this.log('warn', '[HTTP] slow controller action', {
            action: actionName,
            durationMs,
            routeName: context.routeName,
          }, req);
        }

        if (emitLifecycle) {
          this.dispatch('http:controller:finished', {
            controller: context.controllerName,
            action: actionName,
            requestId: context.requestId,
            routeName: context.routeName,
            durationMs,
            statusCode: res?.statusCode ?? res?.raw?.statusCode ?? null,
          }, res);
        }

        return result;
      } catch (error) {
        const durationMs = performance.now() - context.startedAt;

        if (emitLifecycle) {
          this.dispatch('http:controller:error', {
            controller: context.controllerName,
            action: actionName,
            requestId: context.requestId,
            routeName: context.routeName,
            durationMs,
            error,
          }, res);
        }

        const recovered = await this.onActionError(error, context);
        if (!responseEnded(res)) await this._respondWithResult(req, res, recovered);
        return recovered;
      }
    };

    return (req, res, next) => runHandlerChain([...middleware, actionHandler], req, res, next);
  }
}

