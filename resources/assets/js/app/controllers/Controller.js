'use strict';

// resources/assets/js/app/controllers/Controller.js

import { store as defaultStore } from '../../reactive/core/Store.js';

/**
 * Small Http-ish error you can throw from controllers:
 *   throw this.abort(404, 'Not Found')
 *   throw this.abort(403, 'Forbidden', { reason: '...' })
 */
export class ControllerError extends Error {
  constructor(status = 500, message = 'ControllerError', payload = null) {
    super(message);
    this.name = 'ControllerError';
    this.status = Number.isFinite(status) ? status : 500;
    this.payload = payload;
  }
}

function _nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function _isFn(v) {
  return typeof v === 'function';
}

function _toArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function _matchesAction(actionName, only, except) {
  const onlyList = _toArray(only).filter(Boolean);
  const exceptList = _toArray(except).filter(Boolean);

  if (onlyList.length && !onlyList.includes(actionName)) return false;
  if (exceptList.length && exceptList.includes(actionName)) return false;
  return true;
}

function _escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _isDevDefault() {
  // You can set either flag from your dev bootstrap:
  //   globalThis.__RN_DEV__ = true;
  //   globalThis.__DEV__ = true;
  try {
    const g = (typeof globalThis !== 'undefined') ? globalThis : (typeof window !== 'undefined' ? window : {});
    if (g.__RN_DEV__ === true || g.__DEV__ === true) return true;
  } catch {}
  return false;
}

/**
 * A “whole new level” Base Controller:
 * - Auto-wraps & binds all public methods (non-underscore) as route handlers
 * - Controller-level middleware: this.use(fn, { only, except }) / this.middleware(...)
 * - before/after hooks: this.beforeEach(fn), this.afterEach(fn)
 * - Shared view data: this.share({ ... }) merged into every res.render()
 * - Cleanup registry: this.onCleanup(fn) collected and returned to Router
 * - Abortable async: this.signal / this.abortController per navigation
 * - Route Context object: this.ctx(req,res,next)
 * - Middleware return semantics match Router: false|string|void (cancel/redirect/continue)
 * - Route mapping sugar: this.controller(Router, ...) + this.resource(Router, ...)
 * - Dev error rendering: render a dev error panel instead of JSON (opt-in)
 *
 * Conventions:
 * - Treat methods starting with "_" as private helpers (NOT wrapped as actions).
 */
export default class Controller {
  constructor(deps = {}) {
    // Allow DI-style dependencies: new MyController({ store, api, logger, router, devErrors, ... })
    if (deps && typeof deps === 'object') {
      Object.assign(this, deps);
    }

    // Default store
    if (!this.store) this.store = defaultStore;

    // Optional “signals view” of the store (if your Store supports it)
    if (!this.$store) {
      this.$store = this.store && _isFn(this.store.getAsSignals) ? this.store.getAsSignals() : this.store;
    }

    // Dev error behavior (optional)
    // - if true: onError renders a debug panel (inline template) via res.render()
    // - if false: onError uses res.json() fallback
    if (typeof this.devErrors !== 'boolean') {
      this.devErrors = _isDevDefault();
    }

    // Optional: override with a view name or a function
    // - string: res.render(viewName, { error, ctx })
    // - fn(err, ctx) => htmlString OR { view, data }
    this.devErrorView = this.devErrorView || null;

    // Shared view data merged into every render
    this._shared = {};

    // Controller middleware + hooks
    this._middleware = []; // [{ fn, only, except }]
    this._before = [];     // [{ fn, only, except }]
    this._after = [];      // [{ fn, only, except }]

    // Action wrapping
    this._rawActions = new Map();     // actionName -> bound raw fn
    this._wrappedActions = new Map(); // actionName -> wrapped handler fn

    // Request-scope (set during action execution)
    this._active = null;

    // Don’t wrap base class methods
    this._reserved = new Set(Object.getOwnPropertyNames(Controller.prototype));

    // Reserve lifecycle-ish method names so subclasses can implement them
    // without being treated as route actions.
    this._reserved.add('boot');
    this._reserved.add('onFinally');
    this._reserved.add('extendCtx');
    this._reserved.add('routes');

    // Wrap all public actions now so routes like Router.get('/', c.home) keep working
    this._autoWrapActions();

    // Optional lifecycle hook
    if (_isFn(this.boot)) {
      this.boot();
    }
  }

  // ---------------------------
  // Route mapping sugar (Controller -> Router)
  // ---------------------------

  /**
   * Sugar for Router.controller().
   *
   * Examples:
   *   docs.controller(Router, '/docs', { name: 'docs', param: 'slug' })
   *   docs.controller(Router, { prefix: '/docs', name: 'docs' })
   */
  controller(Router, prefixOrOpts, opts) {
    const R = Router || this.router || this.Router || (typeof globalThis !== 'undefined' ? globalThis.Router : null);
    if (!R || !_isFn(R.controller)) throw new Error('[Controller.controller] Router.controller(...) is not available');

    if (typeof prefixOrOpts === 'string') {
      return R.controller(prefixOrOpts, this, opts || {});
    }

    return R.controller(this, prefixOrOpts || {});
  }

  /**
   * Sugar for Router.resource().
   *
   * Examples:
   *   posts.resource(Router, '/posts', { name: 'posts', param: 'post' })
   */
  resource(Router, uri, opts = {}) {
    const R = Router || this.router || this.Router || (typeof globalThis !== 'undefined' ? globalThis.Router : null);
    if (!R || !_isFn(R.resource)) throw new Error('[Controller.resource] Router.resource(...) is not available');
    return R.resource(uri, this, opts);
  }

  /**
   * Sugar for Router.resources() plural.
   */
  resources(Router, defs, sharedOpts = {}) {
    const R = Router || this.router || this.Router || (typeof globalThis !== 'undefined' ? globalThis.Router : null);
    if (!R || !_isFn(R.resources)) throw new Error('[Controller.resources] Router.resources(...) is not available');
    return R.resources(defs, sharedOpts);
  }

  // ---------------------------
  // Public API: middleware/hooks
  // ---------------------------

  /**
   * Register controller middleware (runs before action).
   * Supports:
   *  - (ctx) => false|string|void|cleanupFn
   *  - (req,res,next) => next(false|string|err) OR return false|string|void
   */
  use(fn, opts = {}) {
    if (!_isFn(fn)) throw new Error('[Controller.use] fn must be a function');
    this._middleware.push({ fn, only: opts.only, except: opts.except });
    return this;
  }

  /**
   * Alias for use() so it reads like Laravel:
   *   this.middleware(fn)
   */
  middleware(fn, opts = {}) {
    return this.use(fn, opts);
  }

  beforeEach(fn, opts = {}) {
    if (!_isFn(fn)) throw new Error('[Controller.beforeEach] fn must be a function');
    this._before.push({ fn, only: opts.only, except: opts.except });
    return this;
  }

  afterEach(fn, opts = {}) {
    if (!_isFn(fn)) throw new Error('[Controller.afterEach] fn must be a function');
    this._after.push({ fn, only: opts.only, except: opts.except });
    return this;
  }

  // ---------------------------
  // Public API: view helpers
  // ---------------------------

  /**
   * Share data with ALL renders in this controller.
   * Example:
   *   this.share({ appName: 'Rawnode' })
   *   this.share('title', 'Docs')
   */
  share(key, value) {
    if (key && typeof key === 'object') {
      Object.assign(this._shared, key);
      return this;
    }
    if (typeof key === 'string') {
      this._shared[key] = value;
      return this;
    }
    throw new Error('[Controller.share] use share(object) or share(key, value)');
  }

  /**
   * Controller-level render helper (optional).
   * You can still call res.render directly—BaseController will still merge share().
   */
  render(res, viewName, data = {}, opts = {}) {
    if (!res || !_isFn(res.render)) throw new Error('[Controller.render] res.render missing');
    return res.render(viewName, data, opts);
  }

  redirect(res, to) {
    if (!res || !_isFn(res.redirect)) throw new Error('[Controller.redirect] res.redirect missing');
    return res.redirect(to);
  }

  json(res, data) {
    if (!res || !_isFn(res.json)) throw new Error('[Controller.json] res.json missing');
    return res.json(data);
  }

  // ---------------------------
  // Public API: flash/toast helpers (store-backed)
  // ---------------------------

  flashErrors(errors = {}) {
    if (this.store && _isFn(this.store.setErrors)) this.store.setErrors(errors);
    return errors;
  }

  flashOld(input = {}) {
    if (this.store && _isFn(this.store.setOldInput)) this.store.setOldInput(input);
    return input;
  }

  clearFlash() {
    if (this.store && _isFn(this.store.clearFlash)) this.store.clearFlash();
  }

  toast(message, type = 'info', ttlMs) {
    if (!this.store) return;

    // Back-compat: some versions accept only (message)
    if (_isFn(this.store.addNotification)) {
      try {
        if (this.store.addNotification.length >= 2) {
          return this.store.addNotification(message, type, ttlMs);
        }
        return this.store.addNotification(message);
      } catch (e) {
        console.warn('[Controller.toast] addNotification failed:', e);
      }
    }
  }

  // ---------------------------
  // Public API: request-scope helpers
  // ---------------------------

  /**
   * Register cleanup work to be run when route is disposed.
   * Router will call the returned cleanup fn on navigation.
   */
  onCleanup(fn) {
    if (!_isFn(fn)) return;
    if (this._active && Array.isArray(this._active.cleanups)) {
      this._active.cleanups.push(fn);
    }
  }

  /**
   * AbortController signal for the current navigation (if supported).
   * Great for fetch cancellation.
   */
  get signal() {
    return this._active && this._active.abortController ? this._active.abortController.signal : undefined;
  }

  abort(status = 500, message = 'Aborted', payload = null) {
    return new ControllerError(status, message, payload);
  }

  // ---------------------------
  // Route Context
  // ---------------------------

  /**
   * Route Context builder.
   *
   * Lets controller actions be written as either:
   *   - show(req, res, next)  (Express-ish)
   *   - show(ctx)            (Ctx-style)
   *
   * Also usable inside Express-ish actions:
   *   const ctx = this.ctx(req, res, next);
   */
  ctx(req = null, res = null, next = null, extra = {}) {
    const active = this._active || null;

    const _req = req || active?.req || null;
    const _res = res || active?.res || null;
    const _next = next || active?.next || null;

    const action = extra.action ?? active?.action ?? null;
    const startedAt = extra.startedAt ?? active?.startedAt ?? _nowMs();

    const abortController = extra.abortController ?? active?.abortController ?? null;
    const signal = abortController ? abortController.signal : undefined;

    const self = this;
    const g = (typeof globalThis !== 'undefined') ? globalThis : (typeof window !== 'undefined' ? window : {});

    const ctx = {
      controller: self,
      action,
      startedAt,

      req: _req,
      res: _res,
      next: _next,

      // Request bits
      params: _req?.params || {},
      query: _req?.query || {},
      locals: _req?.locals || _res?.locals || {},

      // Store
      store: self.store,
      $store: self.$store,

      // Abortable async
      abortController,
      signal,

      // Response helpers (matches your Router contract)
      render(viewName, data = {}, opts = {}) {
        return self.render(_res, viewName, data, opts);
      },

      redirect(to) {
        return self.redirect(_res, to);
      },

      json(data) {
        return self.json(_res, data);
      },

      // Routing helpers (optional injection)
      // Works if you inject { router: Router } into the controller OR set globalThis.Router = Router
      route(name, params, query) {
        const R = self.router || self.Router || g.Router;
        const fn = R && (typeof R.route === 'function' ? R.route : (typeof R.url === 'function' ? R.url : null));
        return fn ? fn.call(R, name, params, query) : '';
      },

      redirectRoute(name, params, query) {
        const to = ctx.route(name, params, query);
        return self.redirect(_res, to);
      },

      // Flash/UI helpers (store-backed)
      flashErrors(errors = {}) { return self.flashErrors(errors); },
      flashOld(input = {}) { return self.flashOld(input); },
      clearFlash() { return self.clearFlash(); },
      toast(message, type = 'info', ttlMs) { return self.toast(message, type, ttlMs); },

      // Cleanup
      onCleanup(fn) { return self.onCleanup(fn); },
      cleanup(fn) { return self.onCleanup(fn); },

      // Abort helper
      abort(status = 500, message = 'Aborted', payload = null) {
        throw new ControllerError(status, message, payload);
      },

      // Convenience fetch with cancellation
      fetch(input, init = {}) {
        if (typeof fetch !== 'function') throw new Error('[Controller.ctx.fetch] fetch() is not available');
        const opts = { ...(init || {}) };
        if (signal && !opts.signal) opts.signal = signal;
        return fetch(input, opts);
      },

      // Store param resolution (if your Store supports it)
      async resolveParam(nameOrAlias, raw, opts = {}) {
        if (!self.store || typeof self.store.resolveParam !== 'function') return raw;

        // Support both resolveParam(name, raw) and resolveParam(name, raw, ctx)
        if (self.store.resolveParam.length >= 3) {
          return await self.store.resolveParam(nameOrAlias, raw, { req: _req, res: _res, ...opts });
        }
        return await self.store.resolveParam(nameOrAlias, raw);
      },
    };

    // Optional extension point (safe)
    if (typeof self.extendCtx === 'function') {
      try { self.extendCtx(ctx); } catch (e) { console.warn('[Controller.extendCtx] error:', e); }
    }

    return ctx;
  }

  // ---------------------------
  // Core: action wrapping
  // ---------------------------

  /**
   * Explicitly get a wrapped handler for an action name.
   * Most of the time you don't need this because we auto-wrap actions onto `this[action]`.
   */
  action(actionName) {
    const name = String(actionName || '').trim();
    if (!name) throw new Error('[Controller.action] actionName required');

    if (this._wrappedActions.has(name)) {
      return this._wrappedActions.get(name);
    }

    const handler = async (req, res, next) => {
      const startedAt = _nowMs();

      // Build request scope
      const cleanups = [];
      const abortController = (typeof AbortController !== 'undefined') ? new AbortController() : null;

      // safeNext matches Router middleware semantics: false|string|err
      const safeNext = (val) => {
        if (val instanceof Error) throw val;
        if (val === false) return false;
        if (typeof val === 'string') return val;
        return undefined;
      };

      // Save active scope (so this.onCleanup / this.signal work)
      const prev = this._active;
      this._active = { action: name, req, res, next: safeNext, startedAt, cleanups, abortController, ctx: null };

      // Build route context (ctx-style controllers)
      const ctx = this.ctx(req, res, safeNext, { action: name, startedAt, abortController });
      this._active.ctx = ctx;

      // Patch res.render so shared() merges into every render call
      const originalRender = res && _isFn(res.render) ? res.render.bind(res) : null;
      if (originalRender) {
        res.render = (viewName, data = {}, opts = {}) => {
          const merged = { ...this._shared, ...(data || {}) };
          return originalRender(viewName, merged, opts);
        };
      }

      // Always abort pending async on dispose
      if (abortController) {
        cleanups.push(() => {
          try { abortController.abort(); } catch (_) {}
        });
      }

      const finishCleanups = () => {
        if (!cleanups.length) return undefined;
        return () => {
          for (const fn of cleanups) {
            try { fn && fn(); } catch (e) { console.warn('[Controller.cleanup] error:', e); }
          }
        };
      };

      try {
        // 1) beforeEach hooks
        const beforeResult = await this._runList(this._before, name, ctx);
        if (beforeResult && beforeResult.type !== 'continue') {
          return await this._handleShortCircuit(beforeResult, ctx, cleanups);
        }

        // 2) controller middleware
        const mwResult = await this._runList(this._middleware, name, ctx);
        if (mwResult && mwResult.type !== 'continue') {
          return await this._handleShortCircuit(mwResult, ctx, cleanups);
        }

        // 3) action
        const raw = this._rawActions.get(name);
        if (!_isFn(raw)) {
          throw new ControllerError(500, `[Controller] Missing action '${name}' on ${this.constructor?.name || 'Controller'}`);
        }

        // Support both:
        //  - action(req, res, next)
        //  - action(ctx)
        // Heuristic: if it expects >=2 args, treat as Express-ish.
        const result = (raw.length >= 2)
          ? await raw(req, res, safeNext)
          : await raw(ctx);

        // Allow action to short-circuit by returning false|string
        if (result === false) {
          return await this._handleShortCircuit({ type: 'cancel' }, ctx, cleanups);
        }
        if (typeof result === 'string') {
          return await this._handleShortCircuit({ type: 'redirect', to: result }, ctx, cleanups);
        }

        // 4) afterEach hooks
        const afterResult = await this._runList(this._after, name, ctx);
        if (afterResult && afterResult.type !== 'continue') {
          return await this._handleShortCircuit(afterResult, ctx, cleanups);
        }

        // 5) merge cleanup: action return + registered
        if (typeof result === 'function') {
          cleanups.unshift(result);
        }

        return finishCleanups();

      } catch (err) {
        // Give subclass a chance to render/redirect/swallow
        const handled = await this.onError(err, ctx);

        if (handled === true) {
          return finishCleanups();
        }

        // Not handled -> rethrow
        throw err;

      } finally {
        // Restore render
        if (originalRender) res.render = originalRender;

        // restore previous scope (in case controller is reused)
        this._active = prev;

        // Optional: timing hook
        if (_isFn(this.onFinally)) {
          try { this.onFinally({ ...ctx, elapsedMs: _nowMs() - startedAt }); } catch (_) {}
        }
      }
    };

    this._wrappedActions.set(name, handler);
    return handler;
  }

  /**
   * Default error handler:
   * - logs
   * - in devErrors mode: renders a dev error panel via res.render()
   * - otherwise: returns JSON fallback
   */
  async onError(err, ctx) {
    console.error(`[${this.constructor?.name || 'Controller'}:${ctx?.action || '?'}]`, err);

    const res = ctx?.res;
    if (!res) return false;

    if (this.devErrors && _isFn(res.render)) {
      try {
        // Custom renderer
        if (this.devErrorView) {
          if (typeof this.devErrorView === 'function') {
            const out = await this.devErrorView(err, ctx);
            if (out && typeof out === 'object' && out.view) {
              res.render(out.view, out.data || {});
              return true;
            }
            if (typeof out === 'string') {
              res.render(out);
              return true;
            }
          }

          if (typeof this.devErrorView === 'string') {
            res.render(this.devErrorView, {
              error: err,
              status: err?.status || 500,
              message: err?.message || String(err),
              action: ctx?.action,
            });
            return true;
          }
        }

        // Default inline dev panel
        const status = err?.status || 500;
        const name = err?.name || 'Error';
        const message = err?.message || String(err);
        const stack = err?.stack || '';

        const html = `
<div style="padding:16px;max-width:980px;margin:20px auto;border:1px solid #f00;border-radius:10px;">
  <div style="font-family:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;">
    <div style="font-size:14px;margin-bottom:8px;">
      <strong style="color:#b00000;">Controller Error</strong>
      <span style="opacity:.7">(${_escapeHtml(String(ctx?.action || '?'))})</span>
    </div>
    <div style="margin-bottom:8px;">
      <span style="display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid #f00;color:#b00000;">${_escapeHtml(String(status))}</span>
      <span style="margin-left:8px;font-weight:700;">${_escapeHtml(String(name))}</span>
    </div>
    <div style="white-space:pre-wrap;margin-bottom:10px;">${_escapeHtml(String(message))}</div>
    ${stack ? `<pre style="white-space:pre-wrap;opacity:.85;background:rgba(0,0,0,.04);padding:10px;border-radius:8px;overflow:auto;">${_escapeHtml(String(stack))}</pre>` : ''}
  </div>
</div>
`.trim();

        // res.render treats strings with '<' as inline templates (no file lookup)
        res.render(html);
        return true;
      } catch (e) {
        console.warn('[Controller.onError] dev error render failed:', e);
      }
    }

    // JSON fallback
    if (_isFn(res.json)) {
      res.json({
        ok: false,
        error: {
          name: err?.name || 'Error',
          message: err?.message || String(err),
          status: err?.status || 500,
          payload: err?.payload || null,
        },
      });
      return true;
    }

    return false;
  }

  // ---------------------------
  // Internals
  // ---------------------------

  _autoWrapActions() {
    const proto = Object.getPrototypeOf(this);
    const names = Object.getOwnPropertyNames(proto);

    // Controller authors: keep helpers private with "_" prefix.
    for (const name of names) {
      if (!name || name === 'constructor') continue;
      if (name.startsWith('_')) continue;

      // Don’t wrap base class methods
      if (this._reserved.has(name)) continue;

      const desc = Object.getOwnPropertyDescriptor(proto, name);
      if (!desc || !_isFn(desc.value)) continue;

      // bind raw
      const rawBound = desc.value.bind(this);
      this._rawActions.set(name, rawBound);

      // overwrite instance method with wrapped handler so routes can do: Router.get('/', c.home)
      const wrapped = this.action(name);
      Object.defineProperty(this, name, {
        value: wrapped,
        writable: true,
        configurable: true,
      });
    }
  }

  async _handleShortCircuit(result, ctx, cleanups) {
    const res = ctx?.res;

    if (result?.type === 'redirect' && res && _isFn(res.redirect)) {
      res.redirect(result.to);
    }

    // cancel => do nothing (no render). Router will keep previous view mounted if no render happens.
    if (result?.type === 'cancel') {
      // no-op
    }

    if (result?.type === 'error') {
      throw result.error;
    }

    if (!Array.isArray(cleanups) || !cleanups.length) return undefined;

    return () => {
      for (const fn of cleanups) {
        try { fn && fn(); } catch (e) { console.warn('[Controller.cleanup] error:', e); }
      }
    };
  }

  /**
   * Run a list of middleware/hook entries.
   *
   * Supports both signatures:
   *  - (ctx) => false|string|void|cleanupFn
   *  - (req,res,next) => next(false|string|err) OR return false|string|void|cleanupFn
   */
  async _runList(list, actionName, ctx) {
    for (const entry of list) {
      if (!entry) continue;
      const { fn, only, except } = entry;
      if (!_matchesAction(actionName, only, except)) continue;
      if (!_isFn(fn)) continue;

      const out = await this._callHookOrMiddleware(fn, ctx);

      // cleanup
      if (typeof out === 'function') {
        this.onCleanup(out);
        continue;
      }

      // redirect/cancel
      if (out === false) return { type: 'cancel' };
      if (typeof out === 'string') return { type: 'redirect', to: out };

      // error
      if (out instanceof Error) return { type: 'error', error: out };
    }

    return { type: 'continue' };
  }

  async _callHookOrMiddleware(fn, ctx) {
    // Express-ish signature
    if (fn.length >= 3) {
      return await new Promise((resolve, reject) => {
        let finished = false;

        const done = (v) => {
          if (finished) return;
          finished = true;
          resolve(v);
        };

        const next = (v) => {
          // Router-style: next(false|string|err)
          done(v);
        };

        try {
          const ret = fn(ctx.req, ctx.res, next);

          // Support async middleware
          if (ret && typeof ret.then === 'function') {
            ret.then((v) => done(v)).catch((e) => {
              if (finished) return;
              finished = true;
              reject(e);
            });
            return;
          }

          // Support return-value middleware (Router style)
          if (ret !== undefined) {
            done(ret);
            return;
          }

          // Otherwise expect next() to be called.
        } catch (e) {
          if (finished) return;
          finished = true;
          reject(e);
        }
      });
    }

    // Ctx-style
    return await fn(ctx);
  }
}

