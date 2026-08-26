'use strict';

// app/Http/Controllers/Controller.js

import { SchemaValidator } from '#validator';

/**
 * Minimal HttpError that plays nicely with Kernel/Router error handling:
 * - sets `statusCode` (your error handlers already look for it)
 */
export class HttpError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {any} [details]
   */
  constructor(statusCode = 500, message = 'Error', details = null) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends HttpError {
  /**
   * @param {object} errors
   * @param {string} [message]
   * @param {any} [details]
   */
  constructor(errors = {}, message = 'Validation failed', details = null) {
    super(422, message, details);
    this.errors = errors || {};
  }
}

function isPromise(v) {
  return v && typeof v.then === 'function';
}

function toSet(v) {
  if (!v) return null;
  const arr = Array.isArray(v) ? v : [v];
  const s = new Set();
  for (const it of arr) {
    if (it == null) continue;
    const k = String(it).trim();
    if (k) s.add(k);
  }
  return s.size ? s : null;
}

function flatten(list) {
  const out = [];
  const stack = Array.isArray(list) ? list.slice() : [list];
  while (stack.length) {
    const item = stack.shift();
    if (Array.isArray(item)) stack.unshift(...item);
    else if (item != null) out.push(item);
  }
  return out;
}

/**
 * Express-like handler chain composer (supports error middleware by arity 4).
 * IMPORTANT:
 * - Middlewares should call next() to continue (same semantics as your Router pipeline).
 * - If a fn returns a Promise, rejections propagate to next(err).
 */
function composeHandlers(handlers) {
  const fns = flatten(handlers);

  return function composed(req, res, next) {
    let idx = 0;

    const dispatch = (err) => {
      if (idx >= fns.length) return next ? next(err) : undefined;
      const fn = fns[idx++];

      try {
        if (err) {
          if (typeof fn === 'function' && fn.length === 4) {
            const r = fn(err, req, res, dispatch);
            if (isPromise(r)) r.catch(dispatch);
          } else {
            dispatch(err);
          }
          return;
        }

        // skip error middleware on the happy path
        if (typeof fn === 'function' && fn.length === 4) return dispatch();

        const r = fn(req, res, dispatch);
        if (isPromise(r)) r.catch(dispatch);
      } catch (e) {
        dispatch(e);
      }
    };

    dispatch();
  };
}

function responseEnded(res) {
  const raw = res && res.raw ? res.raw : res;
  return !!(raw && (raw.writableEnded || raw.headersSent));
}

/**
 * RawNode Base Controller (advanced + safe with cached instances).
 *
 * Design notes:
 * - Controller instances are cached per-route by the Router (so DO NOT store req/res on `this`).
 * - We compile controller action pipelines once and cache them per action name.
 */
export default class Controller {
  /**
   * @param {any} app RawNode Application instance
   */
  constructor(app) {
    this.app = app;

    // Cached resolved services (safe across requests)
    this._resolved = Object.create(null);

    // Controller-level middleware declarations (Laravel-ish)
    // Each entry: { list: any[], only:Set|null, except:Set|null }
    this._controllerMiddleware = [];

    // Compiled per-action handler cache:
    // actionName -> (req,res,next) => void
    this._actionCache = new Map();

    // Optional: one-time async boot hook
    this._bootPromise = null;
  }

  // ==========================================================
  // Container / service helpers
  // ==========================================================

  resolve(key) {
    return this.app.resolve(key);
  }

  tryResolve(key, fallback = null) {
    try {
      return this.app.resolve(key);
    } catch {
      return fallback;
    }
  }

  /**
   * Resolve and cache a service on the controller instance (safe across requests).
   * @param {string} key
   */
  service(key) {
    const k = String(key);
    if (this._resolved[k] !== undefined) return this._resolved[k];
    const v = this.tryResolve(k, null);
    this._resolved[k] = v;
    return v;
  }

  router() {
    return this.service('router');
  }

  config() {
    return this.service('config');
  }

  // ==========================================================
  // Errors / abort helpers
  // ==========================================================

  abort(statusCode = 500, message = 'Error', details = null) {
    throw new HttpError(statusCode, message, details);
  }

  abortIf(condition, statusCode = 400, message = 'Bad Request', details = null) {
    if (condition) this.abort(statusCode, message, details);
  }

  abortUnless(condition, statusCode = 400, message = 'Bad Request', details = null) {
    if (!condition) this.abort(statusCode, message, details);
  }

  notFound(message = 'Not Found', details = null) {
    this.abort(404, message, details);
  }

  forbidden(message = 'Forbidden', details = null) {
    this.abort(403, message, details);
  }

  unauthorized(message = 'Unauthorized', details = null) {
    this.abort(401, message, details);
  }

  // ==========================================================
  // Response sugar
  // ==========================================================

  ok(res, body = '', status = 200) {
    return res.status(status).send(body);
  }

  json(res, data, status = 200) {
    return res.status(status).json(data);
  }

  view(res, viewName, data = {}, status = 200) {
    return res.status(status).render(viewName, data);
  }

  redirect(res, url, status = 302) {
    res.status(status);
    res.header('Location', String(url || '/'));
    // body is optional; keep minimal
    return res.end('');
  }

  back(req, res, status = 302, fallback = '/') {
    const ref =
      (req && typeof req.header === 'function' && (req.header('referer') || req.header('referrer'))) ||
      (req && req.headers && (req.headers.referer || req.headers.referrer)) ||
      fallback;

    return this.redirect(res, ref || fallback, status);
  }

  // ==========================================================
  // Validation (cooperates with your Request/Response session behavior)
  // ==========================================================

  /**
   * Validate payload.
   * Uses Request.validate() when available (preferred).
   * Note: your Request.validate() flashes errors + old input into session when invalid.:contentReference[oaicite:4]{index=4}
   *
   * @param {any} req
   * @param {object} rules
   * @param {{ data?: 'body'|'all' }} [options]
   */
  validate(req, rules = {}, options = null) {
    // Prefer the Request wrapper implementation
    if (req && typeof req.validate === 'function') {
      // Most implementations validate req.body and flash on fail (already perfect for web flows).
      return req.validate(rules);
    }

    // Fallback (for tests / raw objects)
    const payload =
      options && options.data === 'all'
        ? (req && typeof req.all === 'function' ? req.all() : (req && req.body ? req.body : {}))
        : (req && req.body ? req.body : {});

    const validator = new SchemaValidator(rules);
    return validator.validate(payload || {});
  }

  /**
   * Validate and return sanitizedData (or payload).
   * Throws ValidationError on failure.
   */
  validated(req, rules = {}, options = null) {
    const result = this.validate(req, rules, options);
    if (isPromise(result)) {
      return result.then((r) => {
        if (r && r.isValid) return (r.sanitizedData !== undefined ? r.sanitizedData : (req.body || {}));
        throw new ValidationError((r && r.errors) || {}, 'Validation failed');
      });
    }

    if (result && result.isValid) return (result.sanitizedData !== undefined ? result.sanitizedData : (req && req.body ? req.body : {}));
    throw new ValidationError((result && result.errors) || {}, 'Validation failed');
  }

  /**
   * Validate; on failure:
   * - if wantsJson/xhr => 422 JSON
   * - else => back() (errors/old are already flashed by Request.validate() when session exists):contentReference[oaicite:5]{index=5}
   *
   * Returns:
   * - validated payload on success
   * - null on failure (because response was sent/redirected)
   */
  async validateOrRespond(req, res, rules = {}, options = null) {
    const result = await this.validate(req, rules, options);

    if (result && result.isValid) {
      return result.sanitizedData !== undefined ? result.sanitizedData : (req.body || {});
    }

    const wantsJson = !!(
      (req && typeof req.wantsJson === 'function' && req.wantsJson()) || // built-in:contentReference[oaicite:6]{index=6}
      (req && req.xhr) // if you enabled xhr
    );

    if (wantsJson) {
      res.status(422).json({
        message: 'Validation failed',
        errors: (result && result.errors) || {},
      });
      return null;
    }

    // Web flow: errors + old already flashed by Request.validate() when session exists,
    // and Response.render() injects them automatically into templates.:contentReference[oaicite:7]{index=7}
    this.back(req, res, 302);
    return null;
  }

  // ==========================================================
  // Authorization helpers
  // ==========================================================

  user(req) {
    return (req && req.user) || null;
  }

  guard(req) {
    return (req && req.auth) || null;
  }

  async can(req, ability, ...args) {
    const guard = this.guard(req);
    if (!guard) return false;

    if (typeof guard.can === 'function') return await guard.can(ability, ...args);
    if (typeof guard.allows === 'function') return await guard.allows(ability, ...args);

    return false;
  }

  async authorize(req, ability, ...args) {
    const ok = await this.can(req, ability, ...args);
    if (!ok) this.forbidden();
    return true;
  }

  // ==========================================================
  // Routing helpers
  // ==========================================================

  routeUrl(name, params = null, query = null) {
    const r = this.router();
    if (!r || typeof r.url !== 'function') throw new Error('Router.url() not available');
    return r.url(name, params || Object.create(null), query || null);
  }

  // ==========================================================
  // Optional: Route model binding helper (rawmongo-friendly)
  // ==========================================================

  /**
   * Resolve a model from a route param and attach it onto req.
   *
   * Example:
   *   const user = await this.bindModel(req, 'id', User);
   *   // user is now available; also stored at req.models.user (or custom key)
   */
  async bindModel(req, paramName, ModelClass, options = null) {
    const p = String(paramName || 'id');
    const val = req && req.params ? req.params[p] : undefined;

    if (val == null || val === '') this.notFound();

    // rawmongo commonly provides findById/find/findOne. We try the best candidates.
    let doc = null;

    if (ModelClass && typeof ModelClass.findById === 'function') doc = await ModelClass.findById(val);
    else if (ModelClass && typeof ModelClass.find === 'function') doc = await ModelClass.find(val);
    else if (ModelClass && typeof ModelClass.findOne === 'function') doc = await ModelClass.findOne({ _id: val });

    if (!doc) this.notFound();

    const key = (options && options.as) ? String(options.as) : (ModelClass && ModelClass.name ? ModelClass.name.toLowerCase() : p);
    if (!req.models) req.models = Object.create(null);
    req.models[key] = doc;

    return doc;
  }

  // ==========================================================
  // Controller middleware (Laravel-ish) + compiled action pipeline
  // ==========================================================

  /**
   * Declare controller middleware.
   *
   * Examples:
   *   this.middleware('auth');
   *   this.middleware('auth', { only: ['store','update'] });
   *   this.middleware(['auth', 'throttle']);
   *   this.middleware((req,res,next)=> next());
   */
  middleware(mw, options = null) {
    const list = flatten(mw);

    const entry = {
      list,
      only: toSet(options && options.only),
      except: toSet(options && options.except),
    };

    this._controllerMiddleware.push(entry);

    // action pipelines depend on middleware => invalidate
    this._actionCache.clear();
    return this;
  }

  /**
   * Optional one-time async setup hook.
   * Override in child classes if needed.
   */
  async boot() {}

  async _ensureBooted() {
    if (this._bootPromise) return this._bootPromise;

    // store the promise to handle concurrent first requests safely
    this._bootPromise = Promise.resolve()
      .then(() => (typeof this.boot === 'function' ? this.boot() : undefined))
      .then(() => true);

    return this._bootPromise;
  }

  /**
   * Router integration entrypoint:
   * Router can call this if present instead of directly calling instance[action](...).
   */
  __callAction(action, req, res, next) {
    const name = String(action || '');

    let compiled = this._actionCache.get(name);
    if (!compiled) {
      compiled = this.__compileAction(name);
      this._actionCache.set(name, compiled);
    }

    return compiled(req, res, next);
  }

  __compileAction(action) {
    if (!action || typeof this[action] !== 'function') {
      throw new Error(`Controller action not found: ${this.constructor?.name || 'Controller'}.${action}()`);
    }

    // Compile middleware for this action once
    const stack = [];

    // Ensure boot once (but do NOT force boot if user never needs it)
    stack.push(async (req, res, next) => {
      await this._ensureBooted();
      return next();
    });

    const actionName = String(action);
    const router = this.tryResolve('router', null);
    const middlewareMap = router && router.middlewareMap ? router.middlewareMap : null;

    const resolveMiddlewareRef = (ref) => {
      if (typeof ref === 'string') {
        const key = ref.trim();
        if (!middlewareMap || !middlewareMap[key]) {
          throw new Error(`Unknown middleware alias: ${key}`);
        }
        return middlewareMap[key];
      }
      return ref;
    };

    for (const entry of this._controllerMiddleware) {
      if (!entry || !entry.list || !entry.list.length) continue;

      if (entry.only && !entry.only.has(actionName)) continue;
      if (entry.except && entry.except.has(actionName)) continue;

      for (const spec of entry.list) {
        const mw = resolveMiddlewareRef(spec);

        if (mw && typeof mw.handle === 'function') {
          stack.push((req, res, next) => mw.handle(req, res, next));
        } else if (typeof mw === 'function') {
          stack.push(mw);
        } else {
          throw new Error(`Invalid middleware for ${this.constructor?.name || 'Controller'}: ${String(spec)}`);
        }
      }
    }

    // Final handler wrapper:
    // - calls the action
    // - auto-sends returned values if response not ended
    stack.push(async (req, res, next) => {
      const out = this[action](req, res, next);

      if (isPromise(out)) {
        const result = await out;
        if (result !== undefined && !responseEnded(res)) {
          // Response.send() already auto-jsonifies objects in your Response wrapper.
          res.send(result);
        }
        return;
      }

      if (out !== undefined && !responseEnded(res)) {
        res.send(out);
      }
    });

    // Fast-path: if there’s only boot+action, we still keep it composed (simple + consistent)
    return composeHandlers(stack);
  }
}