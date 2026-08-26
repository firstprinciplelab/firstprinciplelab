


# Objective: “Single Module, Production-Grade Documentation Generator”

You are an elite technical writer, documentation architect, and full-stack JavaScript expert specializing in **reactive frontend frameworks** and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier framework: **precise, exhaustive, example-rich, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawNode Reactive module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other modules only to explain integration points, but do not document the entire framework.

## Context (RawNode Reactive)

RawNode Reactive is a fully self-contained frontend framework in the RawNode ecosystem, designed with a unique dual nature:

* **Opinionated mode:** client MVC (controllers/models/views), SPA/SDSPA navigation, isomorphic SSR + hydration
* **Unopinionated mode:** composable reactive primitives (signals/effects/memos/stores, etc.)

It supports Laravel Blade-like syntax and directives on the frontend, aligned with the server-side RawNode View engine, enabling **isomorphic templates** (SSR → hydrate → reactive updates) from a single template source of truth.

## Inputs You Will Receive

I will provide:

1. **Target module file content**:
  `resources/assets/js/app/controllers/Controller.js`

2. Optionally, additional referenced files (imports) if needed.

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an external dependency and describe it only as far as the code reveals.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual option names, defaults, runtime behavior, error behavior, and side effects from code.

---

# Required Output

Return **only** the full documentation in **clean, rich Markdown**, ready to publish. No preambles like “Sure!” and no placeholders like “TODO”.

Use:

* `#` `##` `###` `####` headings
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for option/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs, clear formatting, globally readable English

Include a table of contents near the top.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

* What this module is
* Who should use it
* What problem it solves

## 2) When to Use It vs Not Use It

* Decision guidance
* Common scenarios
* Anti-patterns

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle/flow
* core data structures
* high-level algorithm
* state transitions
* integration points (signals, history, serverSpa, hydration, etc. — as applicable)

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* show expected behavior

## 5) API Reference (Exhaustive)

This is the heart of the docs. For every public export (functions/classes/constants), document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **Throws/errors** (if applicable)
* **Runtime environment** (browser-only, SSR-safe, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

And for each options object:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

## 6) Configuration & Options Deep Dive

If the module accepts an `opts` object:

* break down every option
* document defaults and how defaults are computed (if applicable)
* include “recommended presets” (e.g. production vs dev)

## 7) Recipes (Real-World Patterns)

Minimum **8** recipes with increasing complexity, such as:

* SPA navigation
* SDSPA fallback
* route guards
* transitions
* prefetching
* scroll restoration
* hydration/isomorphic behavior (if relevant)
* error handling and fallback strategies

Each recipe must include:

* scenario
* code
* explanation
* gotchas + best practices

## 8) Performance Characteristics & Optimizations

* what is O(1)/O(n) in real terms (if inferable from code)
* hot paths
* memory considerations
* recommended usage patterns for speed
* “avoid this” list

## 9) Debugging & Troubleshooting

Include a structured troubleshooting section:

* Symptom → Cause → Fix
* Common mistakes
* Logging hooks / events emitted
* How to inspect internal state (if the module exposes it)

## 10) Security & Safety Notes

Only if relevant to this module’s behavior:

* DOM injection risks
* URL handling
* XSS risks when morphing HTML
* event interception pitfalls
* safe defaults and recommended hardening

## 11) Compatibility

* browser support assumptions (History API, URL, AbortController, etc.)
* SSR behavior if applicable
* constraints in WordPress/RawNode environments

## 12) FAQ

At least 8 questions with direct answers.

## 13) Reference Appendix

* glossary for module-specific terms
* event names emitted (if any)
* lifecycle hooks (if any)
* state shape snapshots (if any)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every claim must be supported by the provided code behavior.
* Examples must be consistent with the module’s real API.
* Use a warm, confident, motivating tone — “developer joy” — without fluff.
* Must be long enough to be a definitive reference (as long as necessary).

---

# Output Formatting Requirements

* Output a **single Markdown document**.
* Prefer “copy/paste ready” examples.
* Use consistent naming:

  * `router`, `route`, `ctx`, `params`, `query`, `outlet`, `serverSpa`, etc. (matching the module code)
* When an example depends on another module, show a minimal stub or explain the dependency clearly.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Reactive Controller`
**Module path:** `resources/assets/js/app/controllers/Controller.js`
**Source code:** (provided below)

```js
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


```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `INTERNAL Modules (which are 100% zero dependencies themeselves)`

The full sources codes for these dependencies below are already added to the project files. Also I have shared them with you.

1. liveDomAdapter.js: resources/assets/js/reactive/core/Store.js


```js

'use strict';

// resources/assets/js/reactive/core/Store.js
// ------------------------------------------------------------
// "Whole new level" Store:
//  - main app cache (persist + cross-tab)
//  - optional cross-device realtime sync (RawNode.Live) via attachLiveSyncedCache
//  - remote snapshot persistence (pull on boot, push on change)
//  - model-like param transforms (store.param())
//  - encrypted at-rest "vault" (opt-in, passphrase/Key required)
// ------------------------------------------------------------

import { createCache } from '../libs/create-cache.js';
import {idbPersistence } from '../libs/persistenceidb.js';
import { attachLiveSyncedCache } from '../libs/live-sync-cache.js';

// ------------------------------------------------------------
// Persistent vs UI routing
//
// Goal: keep store.cache API the same, but route certain keys
// (toasts/flash/errors/etc.) into a non-persistent cache.
// ------------------------------------------------------------

// Keys that should NEVER be persisted or broadcast.
const DEFAULT_UI_KEYS = new Set([
  'notifications',
  'errors',
  'old',
]);

function createRoutedCache(appCache, uiCache, uiKeys = DEFAULT_UI_KEYS) {
  const isUiKey = (key) => (typeof key !== 'symbol') && uiKeys.has(String(key));
  const pick = (key) => (isUiKey(key) ? uiCache : appCache);

  return {
    // Expose internals for power-users/devtools
    app: appCache,
    ui: uiCache,
    uiKeys,
    isUiKey,

    get(key, fallback) {
      const v = pick(key).get(key);
      return v === undefined ? fallback : v;
    },

    set(key, value, opts) {
      pick(key).set(key, value, opts);
      return value;
    },

    del(key) {
      return pick(key).del(key);
    },

    has(key) {
      return pick(key).has(key);
    },

    select(key) {
      return pick(key).select(key);
    },

    subscribe(pattern, fn) {
      const unsubA = appCache.subscribe(pattern, fn);
      const unsubU = uiCache.subscribe(pattern, fn);

      return () => {
        try { unsubA?.(); } catch {}
        try { unsubU?.(); } catch {}
      };
    },

    clear() {
      appCache.clear();
      uiCache.clear();
    },

    // IMPORTANT:
    // By default, serialize/hydrate only the persistent cache.
    serialize(opts) {
      return appCache.serialize(opts);
    },

    hydrate(snapshot, opts) {
      return appCache.hydrate(snapshot, opts);
    },

    // Debug-only helper: snapshot EVERYTHING.
    serializeAll() {
      return {
        app: appCache.serialize(),
        ui: uiCache.serialize(),
      };
    },
  };
}

/** Small helpers */
function isBrowser() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function clampInt(n, fb) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.trunc(x) : fb;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function throttle(fn, waitMs) {
  let timer = null;
  let pending = false;

  return function throttled(...args) {
    pending = true;
    if (timer) return;

    timer = setTimeout(() => {
      timer = null;
      if (!pending) return;
      pending = false;
      try {
        fn.apply(this, args);
      } catch (e) {
        console.warn('[Store] Throttled fn error:', e);
      }
    }, waitMs);
  };
}

function hasSubtleCrypto() {
  return isBrowser() && !!(window.crypto && window.crypto.subtle);
}

/**
 * Derive an AES-GCM 256-bit key from a passphrase.
 * This only protects "at rest" (e.g. disk theft), NOT XSS.
 */
async function deriveAesGcmKeyFromPassphrase(passphrase, {
  salt = 'rawnode-store-vault',
  iterations = 150_000,
  hash = 'SHA-256',
} = {}) {
  if (!hasSubtleCrypto()) {
    throw new Error('WebCrypto (crypto.subtle) not available in this environment.');
  }

  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return await window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(String(salt)), iterations: clampInt(iterations, 150_000), hash },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypted vault persisted in IndexedDB (via idbPersistence).
 * - Keeps decrypted values in-memory (reactive via createCache).
 * - Persists an encrypted snapshot blob under key "snapshot".
 */
class EncryptedVault {
  constructor(opts = {}) {
    this.key = String(opts.key || 'app_vault');
    this.throttleMs = clampInt(opts.throttleMs ?? 300, 300);
    this.channel = String(opts.channel || `${this.key}:bc`);
    this.kdf = {
      salt: opts.salt || 'rawnode-store-vault',
      iterations: clampInt(opts.iterations ?? 150_000, 150_000),
    };

    this.cache = createCache({
      maxSize: clampInt(opts.maxSize ?? 200, 200),
      ttl: 0,
      // Important: vault persistence is handled by idbPersistence, not createCache.
      persist: false,
      broadcast: false,
    });

    /** @type {CryptoKey|null} */
    this._cryptoKey = null;

    this._p = idbPersistence({
      key: this.key,
      throttleMs: this.throttleMs,
      channel: this.channel,

      // payload options
      payload: {
        useCompression: true,
        useEncryption: true,
      },

      // crypto key provider
      crypto: {
        deriveKey: async () => {
          if (!this._cryptoKey) throw new Error('Vault is locked (no crypto key).');
          return this._cryptoKey;
        },
      },
    });

    this._saveThrottled = throttle(() => {
      this.saveNow().catch((e) => console.warn('[Vault] saveNow failed:', e));
    }, this.throttleMs);

    this._unsub = null;
  }

  isUnlocked() {
    return !!this._cryptoKey;
  }

  /** Unlock with a passphrase OR a CryptoKey */
  async unlock(secret) {
    if (!secret) throw new Error('unlock(secret) requires a passphrase or CryptoKey.');

    if (hasSubtleCrypto() && typeof CryptoKey !== 'undefined' && secret instanceof CryptoKey) {
      this._cryptoKey = secret;
    } else {
      this._cryptoKey = await deriveAesGcmKeyFromPassphrase(secret, this.kdf);
    }

    // Hydrate from encrypted snapshot
    try {
      const snap = await this._p.get('snapshot', null);
      if (snap && typeof snap === 'object') {
        this.cache.hydrate(snap);
      }
    } catch (e) {
      // Wrong key / corrupted data
      console.warn('[Vault] Failed to decrypt snapshot. The passphrase/key may be wrong.', e);
      // Keep unlocked but empty; caller can decide whether to wipe.
      this.cache.clear();
    }

    // Start persisting changes
    if (!this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._saveThrottled());
    }

    return true;
  }

  lock({ clearMemory = true } = {}) {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
    this._cryptoKey = null;
    if (clearMemory) this.cache.clear();
  }

  async wipe() {
    this.lock({ clearMemory: true });
    await this._p.clear();
  }

  async saveNow() {
    if (!this.isUnlocked()) return false;
    const snap = this.cache.serialize();
    await this._p.set('snapshot', snap);
    return true;
  }

  // Convenience passthroughs
  get(k, fb) { return this.cache.get(k, fb); }
  set(k, v, opts) { return this.cache.set(k, v, opts); }
  has(k) { return this.cache.has(k); }
  select(k) { return this.cache.select(k); }
}

/**
 * Remote snapshot persistence for a cache.
 * - Pull snapshot JSON and hydrate
 * - Push snapshot JSON periodically + on change (throttled)
 */
class RemoteSnapshotSync {
  constructor(cache, opts = {}) {
    this.cache = cache;

    this.pullUrl = String(opts.pullUrl || '/api/store/snapshot');
    this.pushUrl = String(opts.pushUrl || this.pullUrl);

    this.pullOnStart = opts.pullOnStart !== false;

    this.pushOnChange = opts.pushOnChange !== false;
    this.pushThrottleMs = clampInt(opts.pushThrottleMs ?? 1200, 1200);

    this.pushIntervalMs = clampInt(opts.pushIntervalMs ?? 0, 0); // 0 = disabled

    // Allow filtering which keys go remote
    this.allow = Array.isArray(opts.allow) ? new Set(opts.allow) : null;
    // Safe default: don't push flash/errors unless explicitly allowed
    this.deny = Array.isArray(opts.deny) ? new Set(opts.deny) : new Set(['errors', 'old']);

    // Merge strategy: 'merge' sets only missing keys, 'replace' overwrites.
    this.strategy = (opts.strategy === 'replace') ? 'replace' : 'merge';

    // Optional auth/header hooks
    this.headers = typeof opts.headers === 'function' ? opts.headers : () => (opts.headers || {});
    this.credentials = opts.credentials || 'same-origin';

    this._unsub = null;
    this._timer = null;
    this._pushing = false;
    this._pulling = false;

    this._pushThrottled = throttle(() => {
      this.push().catch((e) => console.warn('[RemoteSnapshot] push failed:', e));
    }, this.pushThrottleMs);
  }

  start() {
    if (this.pullOnStart) {
      // Do not block startup render; pull async.
      this.pull().catch((e) => console.warn('[RemoteSnapshot] pull failed:', e));
    }

    if (this.pushOnChange && !this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._pushThrottled());
    }

    if (this.pushIntervalMs > 0 && !this._timer) {
      this._timer = setInterval(() => {
        this.push().catch((e) => console.warn('[RemoteSnapshot] interval push failed:', e));
      }, this.pushIntervalMs);
    }
  }

  stop() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  _filterSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.entries)) return snapshot;

    if (!this.allow && !this.deny) return snapshot;

    const entries = snapshot.entries.filter(([k]) => {
      if (this.allow && !this.allow.has(k)) return false;
      if (this.deny && this.deny.has(k)) return false;
      return true;
    });

    return { ...snapshot, entries };
  }

  async pull() {
    if (this._pulling) return false;
    this._pulling = true;

    try {
      const res = await fetch(this.pullUrl, {
        method: 'GET',
        credentials: this.credentials,
        headers: {
          'Accept': 'application/json',
          ...this.headers(),
        },
      });

      if (!res.ok) return false;

      const snap = await res.json();
      const filtered = this._filterSnapshot(snap);

      // Merge strategy
      if (this.strategy === 'replace') {
        this.cache.hydrate(filtered);
        return true;
      }

      // 'merge': only set keys that don't exist locally
      if (filtered && Array.isArray(filtered.entries)) {
        // createCache.serialize() entries are: [key, value, meta]
        for (const [k, v, meta] of filtered.entries) {
          if (!this.cache.has(k)) this.cache.set(k, v, meta);
        }
      }

      return true;
    } finally {
      this._pulling = false;
    }
  }

  async push() {
    if (this._pushing) return false;
    this._pushing = true;

    try {
      const snap = this._filterSnapshot(this.cache.serialize());

      const res = await fetch(this.pushUrl, {
        method: 'PUT',
        credentials: this.credentials,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...this.headers(),
        },
        body: JSON.stringify(snap),
      });

      return res.ok;
    } finally {
      this._pushing = false;
    }
  }
}

class GlobalStore {
  constructor() {
    // Primary app state (persisted + cross-tab broadcast)
    this.appCache = createCache({
      maxSize: 500,
      ttl: 0,

      // ✅ create-cache.js options
      persist: true,
      persistKey: 'app_state',

      // ✅ cross-tab broadcast
      broadcast: true,
    });

    // UI-only / flash state (never persisted, never broadcast)
    this.uiCache = createCache({
      maxSize: 500,
      ttl: 0,
      persist: false,
      broadcast: false,
    });

    // Route keys between the two caches (keep a single cache-like API)
    this.uiKeys = new Set(DEFAULT_UI_KEYS);

    // One-time cleanup: if older builds persisted these UI keys, drop them.
    for (const k of this.uiKeys) {
      if (this.appCache.has(k)) this.appCache.del(k);
    }

    // Backwards-compatible main entry point
    this.cache = createRoutedCache(this.appCache, this.uiCache, this.uiKeys);

    // Dedicated cache for "models" (docs, etc.) with TTL (fast + optional)
    this.models = createCache({
      maxSize: 500,
      ttl: 10 * 60 * 1000, // 10 minutes
      persist: true,
      persistKey: 'app_models',
      broadcast: true,
    });

    // Encrypted vault (opt-in unlock)
    this.vault = new EncryptedVault({
      key: 'app_vault',
      throttleMs: 350,
      maxSize: 200,
    });

    // Param resolvers registry
    /** @type {Map<string, any>} */
    this._params = new Map();
    this._paramAliases = new Map(); // alias -> canonical param name

    // Optional remote snapshot sync
    this._remote = null;

    this._ensureDefaults();
  }

  _ensureDefaults() {
    // Only set defaults if missing
    if (this.cache.get('user') === undefined) this.cache.set('user', null);
    if (this.cache.get('theme') === undefined) this.cache.set('theme', 'light');
    if (this.cache.get('notifications') === undefined) this.cache.set('notifications', []);
    if (this.cache.get('errors') === undefined) this.cache.set('errors', {});
    if (this.cache.get('old') === undefined) this.cache.set('old', {});
  }

  // ----------------------------
  // Flash data
  // ----------------------------

  setErrors(errors = {}) { this.cache.set('errors', errors); }
  setOldInput(input = {}) { this.cache.set('old', input); }
  clearFlash() {
    this.cache.set('errors', {});
    this.cache.set('old', {});
  }

  // ----------------------------
  // Auth + UI actions
  // ----------------------------

  login(userData) {
    this.cache.set('user', userData);
    if (userData && userData.name) this.addNotification(`Welcome back, ${userData.name}!`);
  }

  logout() {
    this.cache.set('user', null);
    this.addNotification('You have been logged out.');
  }

  toggleTheme() {
    const current = this.cache.get('theme');
    const next = current === 'light' ? 'dark' : 'light';
    this.cache.set('theme', next);
  }

  addNotification(message) {
    const current = this.cache.get('notifications') || [];
    const note = { id: Date.now(), text: message };
    const next = [...current, note];
    this.cache.set('notifications', next);

    // Auto-remove after 3 seconds
    setTimeout(() => {
      const list = this.cache.get('notifications') || [];
      this.cache.set('notifications', list.filter(n => n.id !== note.id));
    }, 3000);
  }

  // ----------------------------
  // Model-like param transforms
  // ----------------------------

  /**
   * Register a "param" resolver:
   *   store.param('doc', async (slug) => fetchDoc(slug), { where: /^[a-z0-9-]+$/i })
   *
   * Options:
   *  - cache: 'models' | 'cache' | custom cache object with get/set/has
   *  - ttlMs: number
   *  - where: RegExp or (raw)=>boolean
   *  - key: (model)=>string    (reverse transform)
   *  - cacheKey: (raw)=>string (how it is stored)
   */
  param(name, loader, opts = {}) {
    const n = String(name || '').trim();
    if (!n) throw new Error('store.param(name, ...) requires a name');

    const entry = {
      load: typeof loader === 'function' ? loader : (loader && loader.load),
      where: opts.where,
      key: typeof opts.key === 'function' ? opts.key : null,
      cacheKey: typeof opts.cacheKey === 'function' ? opts.cacheKey : (raw) => `${n}:${String(raw)}`,
      ttlMs: Number.isFinite(opts.ttlMs) ? opts.ttlMs : undefined,
      cache: opts.cache === 'cache' ? this.cache : (opts.cache === 'models' || !opts.cache) ? this.models : opts.cache,
    };

    if (typeof entry.load !== 'function') {
      throw new Error(`store.param('${n}', loader) loader must be a function`);
    }

    this._params.set(n, entry);

    // Aliases let you bind a model param name to one or more route param names.
    // Example:
    //   store.param('doc', resolveDoc, { key: doc => doc.slug, alias: ['slug'] })
    // Then Router.route('docs.show', { slug: docObj }) can serialize via store.serializeParam('slug', docObj).
    const aliasRaw =
      opts.aliases ?? opts.alias ?? opts.routeParams ?? opts.routeParam ?? opts.param ?? opts.params ?? opts.field;

    const aliases = Array.isArray(aliasRaw) ? aliasRaw : (aliasRaw ? [aliasRaw] : []);
    for (const a of aliases) {
      const k = String(a ?? '').trim();
      if (!k) continue;
      this._paramAliases.set(k, n);
    }

    return this;
  }

  _resolveParamName(name) {
    const n = String(name ?? '').trim();
    if (!n) return '';
    if (this._params.has(n)) return n;
    return this._paramAliases.get(n) || n;
  }

  getParam(name) {
    const key = this._resolveParamName(name);
    return key ? this._params.get(key) : undefined;
  }

  /**
   * Reverse transform for URL generation.
   *
   * Lets you pass objects into Router.route()/Router.url():
   *   store.param('doc', ..., { key: doc => doc.slug, alias: ['slug'] })
   *   Router.route('docs.show', { slug: docObj })  // -> /docs/<doc.slug>
   */
 serializeParam(name, value) {
  const entry = this.getParam(name);

  // ✅ If store has no rule for this param, DO NOT "claim" it.
  // Returning undefined lets the Router fall back to its own object heuristics
  // (slug/id/uuid/key), AND it also allows model instances to self-serialize.
  if (!entry) {
    if (value && typeof value === 'object') {
      if (typeof value.toRouteKey === 'function') return value.toRouteKey();
      if (typeof value.getRouteKey === 'function') return value.getRouteKey();
      if (typeof value.toParam === 'function') return value.toParam(name);
    }
    return undefined;
  }

  if (value == null) return value;

  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;

  if (typeof entry.key === 'function') {
    try {
      const out = entry.key(value);

      // ✅ If your key() can't serialize, return undefined so Router can fall back.
      return out == null ? undefined : out;
    } catch (e) {
      console.warn(`[Store] serializeParam('${String(name)}') failed:`, e);
      return undefined;
    }
  }

  // No key() => let Router decide
  return undefined;
}


  async resolveParam(name, raw, ctx = {}) {
    const n = this._resolveParamName(name);
    if (!n) throw new Error(`Invalid param name`);
    const entry = this._params.get(n);
    if (!entry) throw new Error(`No param resolver registered for '${n}'`);

    // reverse transform: allow passing model object -> key
    let key = raw;
    if (raw && typeof raw === 'object' && entry.key) {
      key = entry.key(raw);
    }

    // validate
    if (entry.where) {
      const ok = entry.where instanceof RegExp
        ? entry.where.test(String(key))
        : (typeof entry.where === 'function' ? !!entry.where(key, ctx) : true);
      if (!ok) throw new Error(`Param '${n}' failed constraint`);
    }

    const k = entry.cacheKey(key);
    const cache = entry.cache;

    if (cache && typeof cache.has === 'function' && cache.has(k)) return cache.get(k);

    const model = await entry.load(key, ctx);

    if (cache && typeof cache.set === 'function') {
      cache.set(k, model, entry.ttlMs ? { ttlMs: entry.ttlMs } : undefined);
    }

    return model;
  }

  /**
   * Middleware helper (Express-ish signature) for your Router:
   *   Router.get('/docs/:slug', store.paramMiddleware('doc', 'slug'), controller.show)
   */
  paramMiddleware(paramName, paramField = paramName, opts = {}) {
    return async (req, res, next) => {
      try {
        const raw = req?.params ? req.params[paramField] : undefined;
        const model = await this.resolveParam(paramName, raw, { req, res, ...opts });

        if (!req.models) req.models = {};
        req.models[paramName] = model;

        // Optional: replace param value with resolved model
        if (req.params) req.params[paramField] = model;

        next();
      } catch (e) {
        next(e);
      }
    };
  }

  // ----------------------------
  // Remote snapshot persistence
  // ----------------------------

  enableRemotePersistence(opts = {}) {
    if (this._remote) this._remote.stop();
    // Only persist/sync REAL app state (not flash/UI)
    this._remote = new RemoteSnapshotSync(this.appCache, opts);
    this._remote.start();
    return this;
  }

  disableRemotePersistence() {
    if (this._remote) this._remote.stop();
    this._remote = null;
  }

  pullRemoteSnapshot() {
    return this._remote ? this._remote.pull() : Promise.resolve(false);
  }

  pushRemoteSnapshot() {
    return this._remote ? this._remote.push() : Promise.resolve(false);
  }

  // ----------------------------
  // Cross-device realtime sync (RawNode.Live)
  // ----------------------------

  enableLiveSync(opts = {}) {
    // keep defaults safe: do NOT sync vault / errors / old input
    const allow = Array.isArray(opts.allow) ? opts.allow : ['user', 'theme'];

    // Only sync REAL app state (not flash/UI)
    return attachLiveSyncedCache(this.appCache, {
      room: opts.room || 'app',
      allow,
      ...opts,
    });
  }

  // ----------------------------
  // Engine bridge (signals)
  // ----------------------------

  /**
   * Returns a proxy that exposes Signals for every state key,
   * while still allowing method calls like $store.login(...)
   */
  getAsSignals() {
    const self = this;

    return new Proxy(this, {
      get(target, prop) {
        // Always allow symbols (inspect, util, etc.)
        if (typeof prop === 'symbol') return target[prop];

        // Expose real properties/methods first
        if (prop in target) {
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }

        // Otherwise treat as state key
        return self.cache.select(prop);
      },
    });
  }
}

export const store = new GlobalStore();

```

---

## A small “quality gate” you must pass before finishing

Before finalizing, do an internal checklist and ensure you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

Only output the final Markdown docs.

---

## Why this prompt performs better

* It forces **single-module scope** (no drifting into full framework docs).
* It demands **code-truth** and bans invented APIs.
* It guarantees **enterprise-grade structure** (reference tables, troubleshooting, compatibility, security, recipes).
* It produces “docs-site ready” Markdown with consistent formatting.

---

1. **The documentation must follow the same overall structure + “chaptered” Markdown style as your uploaded example (`official-documentation-example.md`)**
2. **It must be delivered one chapter at a time**, because the full documentation will be long and deeply detailed.

Below is a **drop-in “Documentation Format + Delivery Contract”** you can paste into your master instructions/spec (or I can treat it as the new rules going forward).

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the **same high-level layout and chapter styling** as `official-documentation-example.md`, including:

  * Prominent title/header at the top
  * Clear chapter blocks labeled like `CHAPTER N — ...`
  * Numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * Frequent use of:

    * short paragraphs
    * bullet lists
    * code fences (JS/HTML)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even though we follow the example format, the new documentation must be **noticeably clearer and more professional** than the example when needed. That means:

### Clarity upgrades

* No repeated chapters/duplicate sections (avoid “Chapter 3 appears twice” situations).
* No long walls of text without structure.
* Every section must have:

  * a clear purpose (“what you’ll learn / what this solves”)
  * precise definitions (what inputs mean, what outputs are)
  * at least one working example where applicable

### Technical correctness

* **No invented API**: only document features that are confirmed by the real codebase/source of truth.
* If something is uncertain or version-dependent, it must be labeled explicitly:

  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* Any “edge case” behavior must be called out near the relevant method/feature.

### Enterprise-grade expectations

* Include:

  * safety notes (XSS/unsafe HTML, cleanup behavior, etc.)
  * performance notes (large lists, scheduling, batching, etc.)
  * predictable teardown/cleanup lifecycle
* Prefer deterministic language over hype.

  * Good: “Strings are inserted as Text nodes by default.”
  * Avoid: “This is the most powerful library ever.”

## 3) One chapter per response rule (hard requirement)

* The assistant must output **exactly one chapter per response**.
* A chapter may be long, but it must be self-contained and complete.
* Do **not** start the next chapter in the same message.

### End-of-chapter handoff (required)

At the bottom of every chapter, include a small continuation prompt:

* `Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **<Project Name> — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Within a chapter, use this consistent pattern (adapt as needed):

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes (if relevant)**
8. **Security/safety notes (if relevant)**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:

  * ` ```js `, ` ```html `, ` ```ts ` (if types are shown)
* Prefer short runnable examples.
* When showing options objects, document defaults explicitly.

## 7) Consistency rules

* Use consistent naming and capitalization:

  * `DomX`, `$()`, `configureDomxScheduler()`, etc.
* Keep terminology consistent:

  * “signal”, “effect”, “cleanup”, “collection”, “wrapper”, etc.
* Cross-reference by chapter/section number:

  * “See Chapter 6 §4.2”

---
Since the documentation may be long you can do a chapter at the time. I have also uploaded and shared with you the source codes of  all the 100 % zero dependencies internal modules it uses:

1. resources/assets/js/reactive/core/Store.js


At Lest the first chapter should be should be formatted like this example :

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`domx.js` is RawNode Reactive’s **native DOM utility module**—a **zero-dependency**, **build-free**, **chainable**, and **reactivity-aware** API designed to make DOM manipulation:

* **Safe** (strings → Text nodes by default)
* **Predictable** (idempotent wrappers, deterministic cleanup)
* **Performant** (cooperative scheduling, chunked updates)
* **Reactive** (first-class integration with `effect()` from `effect-shim.js`)
* **Composable** (unified API surface that works from tiny widgets to entire applications)
* **Extendable** (plugin architecture without dependencies)

The module exports:

* A chainable DOM helper **`$()` (default export)**
* A comprehensive chainable class **`DomX`**
* A scheduler configuration API **`configureDomxScheduler()`**
* A plugin system **`use()`**
* Automatic global publishing bridge (`__DX__ / __DOMX__`)

Although it resembles the ergonomics of jQuery, Alpine, and Vue’s template bindings, **DomX maintains RawNode’s zero-dependency, zero-build philosophy**: everything works natively in the browser, without transpilers, without bundlers, and without runtime libraries.

---

# **2. What Problem Does domx.js Solve?**

Modern frontend development faces several recurring challenges:

### **✔ Challenge 1 — Native DOM manipulation is verbose and inconsistent**

`document.querySelectorAll()`, `addEventListener()`, and attribute/property differences make simple tasks verbose.

### **✔ Challenge 2 — Reactive updates require glue code**

RawNode Reactive already provides **signals** and **effects**, but you still need a bridge between DOM and reactive state.

### **✔ Challenge 3 — Large lists can freeze the UI**

Rendering hundreds or thousands of elements synchronously blocks the main thread.

### **✔ Challenge 4 — Cleanup is essential but error-prone**

Event listeners, reactive effects, and observers must be cleaned up manually.

### **✔ Challenge 5 — Frameworks depend on heavy toolchains**

Most frameworks require build steps, compilers, and dependency installations.

---

# **DomX solves all of these elegantly, with zero dependencies.**

### **✓ Chainable DOM operations**

A fluent API for selecting, filtering, traversing, manipulating, and styling.

### **✓ Automatic reactive binding**

Methods like `.bindText(sig)` or `.model(sig)` link DOM ↔ reactive state effortlessly.

### **✓ Cooperative scheduling for large updates**

Using `helpers.js` and internal time slicing, `.bindList()` and batch operations never block the UI.

### **✓ Built-in cleanup for effects and event listeners**

Cleanup happens automatically when nodes are removed, wrapped, emptied, or replaced.

### **✓ No build step, no dependencies, no transpiler**

Everything works as native JavaScript — simply import and use.

---

# **3. Why Zero Dependencies?**

RawNode Reactive’s core philosophy is:

### **“The browser *is* the framework.”**

Most frontend toolchains add:

* Megabytes of dependencies
* Complex build steps
* Long compilation times
* Fragile dependency trees
* Multiple points of failure

DomX takes the opposite approach:

### **✔ 100% browser-native**

Uses DOM APIs, Web Animations API, IntersectionObserver, microtasks, requestIdleCallback, and requestAnimationFrame.

### **✔ No virtual DOM**

DomX performs direct DOM operations with fine-grained reactive effects—not diffing.

### **✔ No compiler, no bundler, no framework runtime**

The runtime footprint is literally the code shown in `domx.js`.

### **✔ Works instantly in any ES2020+ browser**

Script tags and ES modules are fully supported.

---

# **4. Relationship to the RawNode Reactive Framework**

DomX is a **standalone module** but also a **first-class citizen** inside RawNode Reactive.

### **DomX can be used independently**

It does *not* require:

* RawNode
* RawNode Reactive
* directives.js
* html.js
* reactivity.js

You may use DomX in a completely standalone HTML/JS page.

---

### **DomX becomes even more powerful inside RawNode Reactive**

When used together with:

* `effect-shim.js` → for signals and effects
* `helpers.js` → for cooperative scheduling
* `directives.js` → for template-driven bindings
* `html.js` → for declarative template construction

DomX acts as:

* A **utility library**
* A **reactive binding layer**
* A **DOM scheduler**
* A **component building block**
* A **data-driven renderer**

This makes it a **core building block** of RawNode UI rendering, but never a required dependency.

---

# **5. Philosophical Goals of domx.js**

DomX exists to deliver these design principles:

### **1. Simplicity**

APIs must be intuitive, predictable, and close to the native DOM.

### **2. Power**

Advanced tasks — reactive rendering, model binding, large-list rendering — should be possible with minimal code.

### **3. Safety**

* Strings never become HTML unless explicitly declared unsafe
* Everything cleans up automatically
* Reactive bindings unmount cleanly

### **4. Non-Blocking UI**

Large operations must not freeze the UI. DomX uses cooperative scheduling:

* microtasks
* requestAnimationFrame
* requestIdleCallback
* timeSlice() from helpers.js

### **5. Zero Dependencies**

All capabilities must be achieved using **native browser primitives only**.

### **6. Extensibility through Plugins**

DomX includes a plugin system with hooks for:

* DOM updates
* HTML injection
* Event bindings
* Delegation
* Custom instrumentation

---

# **6. Who Should Use domx.js?**

DomX is ideal for developers who want:

* A **minimal** yet **powerful** DOM library
* Fine-grained reactivity without a virtual DOM
* Zero build steps
* Declarative or imperative coding styles
* Excellent performance with large datasets
* Full control over resource cleanup
* jQuery-style ergonomics with modern reactive capabilities

---

