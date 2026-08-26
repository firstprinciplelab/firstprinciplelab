'use strict';

// src/http/Kernel.js


import { Request } from "./Request.js";
import { Response } from "./Response.js";
import { JsonParser } from "./middleware/JsonParser.js";
import { AuthMiddleware } from "./middleware/AuthMiddleware.js";
import { StaticFileMiddleware } from "./middleware/StaticFileMiddleware.js";
import { ExceptionHandler } from "./exceptions/ExceptionHandler.js";
import path from "node:path";

const EMPTY_PARAMS = Object.freeze(Object.create(null));
const NOT_FOUND = Buffer.from('Not Found');
const INTERNAL_ERROR = Buffer.from('Internal Server Error');


const INTERNAL_ERROR_JSON = Buffer.from('{"error":"Internal Server Error"}');
const INTERNAL_ERROR_JSON_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Content-Length": String(INTERNAL_ERROR_JSON.length),
});

const JSON_PARSER_OPTIONS = Object.freeze({
  maxBytes: 1024 * 1024,        // 1MB
  asyncThresholdBytes: 64 * 1024 // 64KB: offload JSON.parse only for big bodies
});



function rawResponseOf(res) {
  if (!res) return null;
  if ("raw" in Object(res)) {
    const raw = res.raw;
    return raw && typeof raw.end === "function" ? raw : null;
  }
  return typeof res.end === "function" ? res : null;
}

function responseUnavailable(res) {
  const raw = rawResponseOf(res);
  return !raw || raw.destroyed === true || raw.closed === true || raw.writableEnded === true || raw.writableFinished === true;
}

function invokeTrackedMiddleware(res, invoke, next) {
  const release = typeof res?._beginAsync === "function" ? res._beginAsync() : () => {};

  try {
    const value = invoke();
    if (!value || typeof value.then !== "function") {
      release();
      return value;
    }

    const handled = Promise.resolve(value).catch(next);
    Promise.resolve(handled).then(release, release);
    return handled;
  } catch (error) {
    release();
    return next(error);
  }
}

/**
 * Dispatch an in-process HTTP runtime signal.
 *
 * HTTP lifecycle notifications intentionally carry live Request, Response,
 * IncomingMessage, and ServerResponse references for backward compatibility.
 * RawNode Events v2 exposes dispatchRuntime() for this exact case: listeners,
 * metrics, diagnostics, context, and error isolation remain active while the
 * non-serializable object graph is excluded from payload-size admission,
 * history, durability, and broadcasting.
 *
 * The dispatch() fallback preserves compatibility with older event buses.
 */
function dispatchRuntimeEvent(events, eventName, ...args) {
  if (!events) return undefined;

  if (typeof events.dispatchRuntime === "function") {
    return events.dispatchRuntime(
      eventName,
      ...args,
    );
  }

  if (typeof events.dispatch === "function") {
    return events.dispatch(
      eventName,
      ...args,
    );
  }

  return undefined;
}

function canDispatchRuntimeEvent(events) {
  return !!(
    events &&
    (
      typeof events.dispatchRuntime === "function" ||
      typeof events.dispatch === "function"
    )
  );
}

function normalizeMiddleware(mw) {
  if (!mw) return null;

  // Object middleware: { handle(req,res,next) }
  if (mw.handle) {
    return (req, res, next) => invokeTrackedMiddleware(res, () => mw.handle(req, res, next), next);
  }

  // Function middleware: (req,res,next)
  if (typeof mw === "function") {
    return (req, res, next) => invokeTrackedMiddleware(res, () => mw(req, res, next), next);
  }

  return null;
}

export class Kernel {
  /**
   * @param {Application} app
   * @param {Router} router
   */
  constructor(app, router) {
    this.app = app;
    this.router = router;

    // Hard fail early if router wiring is wrong (prevents runtime 'runRoute is not a function')
    if (!this.router || typeof this.router.runRoute !== "function") {
      throw new Error("[Kernel] Router instance is invalid: missing runRoute(). Check container('router') binding.");
    }

    this.middleware = []; // Global middleware


        // EventBus v2 (lazy resolved)
    this._events = null;

    // Request context id header config (lazy)
    this._ctxHeaderName = null;
    this._ctxHeaderLower = null;
    this._ctxExposeHeader = null;

    // Central exception handler (lazy resolved; falls back to built-in handler)
    this._exceptionHandler = null;



    const jsonParser = new JsonParser(JSON_PARSER_OPTIONS);

// ------------------------------------------------------------
// Static files (two layers)
//  1) Root allowlist (favicon/robots/.well-known/etc) served from public root
//  2) Assets mount (e.g. /assets/*) + legacy aliases (/css, /js, /img...) served from public/<diskSubdir>
// ------------------------------------------------------------
const config = this.app.resolve("config");
const appCfg = config.get("app") || {};
const assetsCfg = config.get("assets") || appCfg.assets || {};

const isProd = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";


const normalizeMount = (m) => {
  let s = String(m ?? "/assets").trim();
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/+$/, "");
  return s === "" ? "/" : s;
};

const joinMount = (base, rel) => {
  const r = String(rel || "").replace(/^\/+/, "");
  const b = String(base || "/").replace(/\/+$/, "");
  if (!b || b === "/") return "/" + r;
  return b + "/" + r;
};

const assetsMount = normalizeMount(assetsCfg.mount ?? assetsCfg.path ?? "/assets");

// public root (disk)
const publicRoot =
  assetsCfg.publicRoot ??
  assetsCfg.publicPath ??
  appCfg.publicPath ??
  path.join(process.cwd(), "public");

// disk folder containing assets (defaults to <public>/<mountDir>)
const diskSubdirRaw =
  assetsCfg.diskSubdir ??
  assetsCfg.publicSubdir ??
  assetsCfg.dir ??
  assetsMount.replace(/^\//, "");
const diskSubdir = String(diskSubdirRaw || "").replace(/^\/+|\/+$/g, "");
const assetsDiskRoot = diskSubdir ? path.join(publicRoot, diskSubdir) : publicRoot;

// aliases (legacy URLs rewrite into the mount)
const defaultAliases = {
  "/css": joinMount(assetsMount, "css"),
  "/js": joinMount(assetsMount, "js"),
  "/img": joinMount(assetsMount, "img"),
  "/fonts": joinMount(assetsMount, "fonts"),
  "/less": joinMount(assetsMount, "less"),
  "/swf": joinMount(assetsMount, "swf"),
};

const aliases =
  assetsCfg.aliases && typeof assetsCfg.aliases === "object" && !Array.isArray(assetsCfg.aliases)
    ? assetsCfg.aliases
    : defaultAliases;

const staticCfg = assetsCfg.static || {};
const rootStaticCfg = assetsCfg.rootStatic || {};

// -----------------------
// Root allowlist matcher
// -----------------------
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const compileAllowlist = (rules) => {
  const exact = new Set();
  const prefixes = [];

  for (const r of rules || []) {
    const s = String(r || "").trim();
    if (!s) continue;

    if (s.endsWith("/*")) {
      // treat as prefix
      let p = s.slice(0, -1); // keep trailing slash
      if (!p.startsWith("/")) p = "/" + p;
      prefixes.push(p);
    } else {
      let e = s;
      if (!e.startsWith("/")) e = "/" + e;
      exact.add(e);
    }
  }

  const prefixRe =
    prefixes.length ? new RegExp("^(?:" + prefixes.map(escapeRe).join("|") + ")") : null;

  return (p) => {
    const s = String(p || "");
    return exact.has(s) || (prefixRe ? prefixRe.test(s) : false);
  };
};

// Default root allowlist (can override in config/assets.js)
const defaultRootFiles = [
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/site.webmanifest",
  "/manifest.json",
  "/browserconfig.xml",
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
  "/mstile-150x150.png",
  "/.well-known/*",
];

const rootFiles = Array.isArray(assetsCfg.rootFiles) && assetsCfg.rootFiles.length
  ? assetsCfg.rootFiles
  : defaultRootFiles;

const isRootStaticPath = compileAllowlist(rootFiles);

// -----------------------
// Create the two middlewares
// -----------------------
const rootStatic = new StaticFileMiddleware(publicRoot, {
  mount: "/",
  aliases: null,

  // root defaults (config can override via assets.rootStatic)
  skipNoExt: false, // allow extensionless /.well-known/* files
  ...staticCfg,
  ...rootStaticCfg,
});

const assetsStatic = new StaticFileMiddleware(assetsDiskRoot, {
  mount: assetsMount,
  aliases,
  ...staticCfg,
});


let sourceStatic = null;

// ------------------------------------------------------------
// Source assets overlay (resources/assets -> same URL mount in dev)
// ------------------------------------------------------------
// This enables a Laravel-like convention:
//   - authoring in /resources/assets/** (JS/CSS/images)
//   - serving at /assets/** in development
//   - falling through to /public/assets/** when not found
//
// In production this is typically disabled (assets should be built/published to /public).
const sourceCfg = assetsCfg.source || {};
const sourceEnabled = sourceCfg.enabled ?? (!isProd);

if (sourceEnabled) {
  const appRoot = this.app?.rootPath ?? process.cwd();
  const rootRaw = sourceCfg.root ?? sourceCfg.path ?? "resources/assets";
  const rootStr = String(rootRaw || "resources/assets");
  const sourceRoot = path.isAbsolute(rootStr) ? rootStr : path.join(appRoot, rootStr);

  const sourceMount = normalizeMount(sourceCfg.mount ?? sourceCfg.urlMount ?? assetsMount);

  const sourceStaticCfg =
    sourceCfg.static && typeof sourceCfg.static === "object" && !Array.isArray(sourceCfg.static)
      ? sourceCfg.static
      : {};

  // If we mount source assets at the same URL, reuse aliases so "/css" hits source too.
  const sourceAliases =
    sourceCfg.aliases && typeof sourceCfg.aliases === "object" && !Array.isArray(sourceCfg.aliases)
      ? sourceCfg.aliases
      : sourceMount === assetsMount
        ? aliases
        : null;

  sourceStatic = new StaticFileMiddleware(sourceRoot, {
    mount: sourceMount,
    aliases: sourceAliases,

    // Dev-friendly defaults (can override in assets.source.static)
    maxAgeSeconds: 0,
    cacheControl: true,
    etag: true,
    precompressed: false,

    ...sourceStaticCfg,
  });

  this.sourceAssetsStaticMiddleware = sourceStatic;
}


// Keep a back-compat reference (if any other code expects this)
this.staticFileMiddleware = assetsStatic;
this.assetsStaticMiddleware = assetsStatic;
this.rootStaticMiddleware = rootStatic;

// Gate root static by allowlist
const rootStaticGate = (req, res, next) => {
  const p = req?.path ? (typeof req.path === "function" ? req.path() : req.path) : "";
  if (!isRootStaticPath(p)) return next();
  return rootStatic.handle(req, res, next);
};


this.middleware = [
  // 1) root allowlisted files
  rootStaticGate,
];

// 2) source assets overlay (dev) — checked before public assets
if (sourceStatic) {
  this.middleware.push(sourceStatic);
}

// 3) mounted public assets (+ legacy aliases)
this.middleware.push(assetsStatic);

// 4) JSON parser (last)
this.middleware.push(jsonParser);


if (this.app.container?.has?.("kernel.global")) {
  const globalMiddleware = this.app.resolve("kernel.global");
  if (Array.isArray(globalMiddleware)) {
    this.middleware = this.middleware.concat(globalMiddleware);
  }
}



    // Route middleware aliases
        // Route middleware aliases
    // Ultra mode bypasses globals, so allow enabling key middleware per-route.
    this.routeMiddleware = {
      auth: new AuthMiddleware(),

      // Per-route JSON parsing (useful when globals are bypassed)
      //json: new JsonParser(),
            // Per-route JSON parsing (useful when globals are bypassed)
      json: jsonParser,


      // Per-route session enablement (skips if session already exists)
      session: (req, res, next) => {
        if (req.session !== undefined) return next();

        // Lazy session middleware discovery (only check until found)
        if (!this._sessionChecked) {
          this._sessionChecked = true;
          if (this.app.container?.has?.("session.middleware")) {
            const mw = this.app.resolve("session.middleware");
            this._sessionFn = normalizeMiddleware(mw);
          }
        } else if (!this._sessionFn && this.app.container?.has?.("session.middleware")) {
          const mw = this.app.resolve("session.middleware");
          this._sessionFn = normalizeMiddleware(mw);
        }

        const fn = this._sessionFn;
        if (!fn) return next();
        return fn(req, res, next);
      },
    };

    // this.routeMiddleware = {
    //   auth: new AuthMiddleware(),
    // };

    // Additive enterprise aliases registered by HttpServiceProvider. This keeps
    // `Route.middleware('throttle:60,1m')`, `cors`, `security`, etc. working
    // without changing the existing auth/json/session aliases.
    try {
      const extraRouteMiddleware = this.app.container?.has?.('http.routeMiddleware')
        ? this.app.resolve('http.routeMiddleware')
        : null;

      if (extraRouteMiddleware && typeof extraRouteMiddleware === 'object') {
        Object.assign(this.routeMiddleware, extraRouteMiddleware);
      }
    } catch {
      // keep the original route middleware map intact
    }

    if (this.router.setMiddlewareMap) {
      this.router.setMiddlewareMap(this.routeMiddleware);
    }

    // Pre-normalize global middleware so we don't branch per request
    this._global = [];
    for (let i = 0; i < this.middleware.length; i++) {
      const fn = normalizeMiddleware(this.middleware[i]);
      if (fn) this._global.push(fn);
    }

    // Middleware that must run after Session has hydrated the request but
    // before route middleware/controllers. Auth context is the first canonical
    // user of this stage. The array stores normalized wrappers only.
    this._afterSession = [];
    this._afterSessionSources = new Set();

    // Session middleware (lazy discovery once it exists)
    this._sessionFn = null;
    this._sessionChecked = false;

        // Event bus (lazy discovery once it exists)
    this._events = null;
    this._eventsChecked = false;

    this._onError = (err, req, res) => {
      try {
        let handler = this._exceptionHandler;

        if (!handler) {
          try {
            handler = this.app.container?.has?.("http.exceptions")
              ? this.app.resolve("http.exceptions")
              : null;
          } catch {
            handler = null;
          }

          this._exceptionHandler = handler || new ExceptionHandler({ logger: console });
          handler = this._exceptionHandler;
        }

        return handler.handle(err, req, res);
      } catch (fatal) {
        try {
          console.error("[HTTP] Fatal exception handler error:", fatal);
          const raw = rawResponseOf(res);
          if (!raw || responseUnavailable(raw) || raw.headersSent) return;
          raw.writeHead(500, INTERNAL_ERROR_JSON_HEADERS);
          raw.end(INTERNAL_ERROR_JSON);
        } catch (_) {}
      }
    };


  }

  use(middleware) {
    this.middleware.push(middleware);
    const fn = normalizeMiddleware(middleware);
    if (fn) this._global.push(fn);
    return this;
  }

  /**
   * Register middleware that runs after Session and before route dispatch.
   * This stage is request-scoped, order-preserving, and intentionally skipped
   * by ultra/raw routes.
   */
  useAfterSession(middleware, options = {}) {
    if (!middleware) return this;
    const source = options.id || middleware;
    if (this._afterSessionSources?.has(source)) return this;
    const fn = normalizeMiddleware(middleware);
    if (!fn) return this;
    this._afterSessionSources ||= new Set();
    this._afterSession ||= [];
    this._afterSessionSources.add(source);
    this._afterSession.push(fn);
    return this;
  }

  afterSession(middleware, options = {}) {
    return this.useAfterSession(middleware, options);
  }

  usePostSession(middleware, options = {}) {
    return this.useAfterSession(middleware, options);
  }

  _runAfterSession(req, res, destination, onError) {
    const stack = this._afterSession || [];
    if (!stack.length) return destination();

    let index = 0;
    let completed = false;
    const next = (error) => {
      if (completed) return;
      if (error) {
        completed = true;
        return onError(error, req, res);
      }
      if (index >= stack.length) {
        completed = true;
        return destination();
      }
      const middleware = stack[index++];
      try {
        return middleware(req, res, next);
      } catch (caught) {
        return next(caught);
      }
    };
    return next();
  }


    _resolveEvents() {
    try {
      return this.app.resolve('events');
    } catch {
      return null;
    }
  }

  _getContextHeaderConfig() {
    if (this._ctxHeaderName) {
      return {
        headerName: this._ctxHeaderName,
        headerLower: this._ctxHeaderLower,
        exposeHeader: this._ctxExposeHeader,
      };
    }

    let headerName = 'x-request-id';
    let exposeHeader = true;


        try {
      const cfg = this.app.resolve('config');

      const safeGet = (key) => {
        try {
          return cfg.get(key);
        } catch {
          return undefined;
        }
      };

      headerName =
        safeGet('events.context.header') ||
        safeGet('app.events.context.header') ||
        'x-request-id';

      exposeHeader =
        safeGet('events.context.exposeHeader') ??
        safeGet('app.events.context.exposeHeader') ??
        true;
    } catch {
      // ignore
    }


    // try {
    //   const cfg = this.app.resolve('config');
    //   headerName =
    //     cfg.get('events.context.header', null) ||
    //     cfg.get('app.events.context.header', null) ||
    //     'x-request-id';

    //   exposeHeader =
    //     cfg.get('events.context.exposeHeader', null) ??
    //     cfg.get('app.events.context.exposeHeader', null) ??
    //     true;
    // } catch {
    //   // ignore
    // }

    this._ctxHeaderName = String(headerName || 'x-request-id');
    this._ctxHeaderLower = this._ctxHeaderName.toLowerCase();
    this._ctxExposeHeader = exposeHeader !== false;

    return {
      headerName: this._ctxHeaderName,
      headerLower: this._ctxHeaderLower,
      exposeHeader: this._ctxExposeHeader,
    };
  }

  handle(rawReq, rawRes) {
    // Lazy resolve (don’t permanently cache null, so late provider registration still works)
    let events = this._events;
    if (!events) {
      events = this._resolveEvents();
      if (events) this._events = events;
    }

    // If EventBus supports context, create one per request and run inside it
    if (events && typeof events.createContext === 'function' && typeof events.run === 'function') {
      const { headerName, headerLower, exposeHeader } = this._getContextHeaderConfig();

      const inbound = rawReq?.headers?.[headerLower];
      const inboundId = (typeof inbound === 'string' && inbound.length > 0) ? inbound : null;

      const ctx = events.createContext({
        id: inboundId || undefined,
        transport: 'http',
        method: rawReq.method,
        url: rawReq.url,
        ip: rawReq.socket?.remoteAddress,
        port: rawReq.socket?.remotePort,
        userAgent: rawReq.headers?.['user-agent'],
      });

      if (exposeHeader && ctx?.id && rawRes && !rawRes.headersSent) {
        try {
          rawRes.setHeader(headerName, ctx.id);
        } catch {
          // ignore
        }
      }

      return events.run(ctx, () => this._handleCore(rawReq, rawRes, events));
    }

    // Fallback: no context support
    return this._handleCore(rawReq, rawRes, events);
  }


    _handleCore(rawReq, rawRes, events) {
    const request = Request.capture(rawReq);
    const response = Response.capture(rawRes, this.app, request);

    request.app = this.app;

    // Session middleware (lazy discovery once it exists)
    if (!this._sessionChecked) {
      this._sessionChecked = true;
      if (this.app.container?.has?.("session.middleware")) {
        const mw = this.app.resolve("session.middleware");
        this._sessionFn = normalizeMiddleware(mw);
      }
    } else if (!this._sessionFn && this.app.container?.has?.("session.middleware")) {
      // If the session provider registers after first request in some setups, re-check.
      const mw = this.app.resolve("session.middleware");
      this._sessionFn = normalizeMiddleware(mw);
    }

    const canDispatch = canDispatchRuntimeEvent(events);

    // Response lifecycle -> events (must run BEFORE pooling cleanup)
    if (canDispatch) {
      const startNs = process.hrtime.bigint();
      const raw = response.raw;

      const onFinish = () => {
        raw.removeListener("close", onClose);
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        dispatchRuntimeEvent(events, "http:response:finished", request, response, {
          durationMs,
          statusCode: raw.statusCode,
        });
      };

      const onClose = () => {
        raw.removeListener("finish", onFinish);
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        dispatchRuntimeEvent(events, "http:response:closed", request, response, {
          durationMs,
          statusCode: raw.statusCode,
        });
      };

      // Response.capture() attaches finish/close handlers for pooling cleanup. We PREPEND so
      // our handlers run before pooled objects are reset/released.
      raw.prependOnceListener("finish", onFinish);
      raw.prependOnceListener("close", onClose);

      dispatchRuntimeEvent(events, "http:request:received", request, response);
    }

    const onError = canDispatch
      ? (err, req, res) => {
          dispatchRuntimeEvent(events, "http:request:error", err, req, res);
          return this._onError(err, req, res);
        }
      : this._onError;

    // Run global middleware stack (pre-normalized wrappers)
    const stack = this._global || [];
    let idx = 0;

    const dispatchMatched = () => {
      const match = this.router.match(rawReq.method, rawReq.url);

      if (!match || !match.handler) {
        if (canDispatch) {
          // keep signature consistent with handleUltra() not-found dispatch
          dispatchRuntimeEvent(events, "http:route:not_found", rawReq, rawRes);
        }
        rawRes.statusCode = 404;
        rawRes.end(NOT_FOUND);
        return;
      }

      const route = match.handler;
      request.params = match.params || EMPTY_PARAMS;
      request.route = route;
      request.routeName = route?.name || null;
      if (rawReq) {
        rawReq.params = request.params;
        rawReq.route = route;
        rawReq.routeName = request.routeName;
      }

      const runRoute = () => {
        // runRoute uses the matched route directly (no re-match)
        this.router.runRoute(route, request, response, onError);
      };

      const runAfterSession = () => {
        this._runAfterSession(request, response, runRoute, onError);
      };

      // Back-compat default:
      // - If `_usesSession` is undefined, assume TRUE (old kernel behavior = session runs).
      // - Allow explicit opt-out by setting `route._usesSession = false`.
      const sessionFn = this._sessionFn;
      const shouldRunSession = !!sessionFn && (route?._usesSession !== false);

      if (shouldRunSession) {
        sessionFn(request, response, (sessErr) => {
          if (sessErr) return onError(sessErr, request, response);
          runAfterSession();
        });
        return;
      }

      runAfterSession();
    };

    const next = (err) => {
      if (err) return onError(err, request, response);

      if (idx < stack.length) {
        const fn = stack[idx++];
        fn(request, response, next);
        return;
      }

      dispatchMatched();
    };

    next();
  }


  _handleCoreOLD(rawReq, rawRes, events) {
    const startMs = Date.now();

    const request = Request.capture(rawReq);
    const response = Response.capture(rawRes, this.app, request);

    request.app = this.app;

    // Response lifecycle -> events
    if (canDispatchRuntimeEvent(events)) {
      let finished = false;

      rawRes.once('finish', () => {
        finished = true;
        dispatchRuntimeEvent(events, 'http:response:sent', {
          request,
          response,
          statusCode: rawRes.statusCode,
          durationMs: Date.now() - startMs,
        });
      });

      rawRes.once('close', () => {
        if (finished) return;
        dispatchRuntimeEvent(events, 'http:response:closed', {
          request,
          response,
          statusCode: rawRes.statusCode,
          durationMs: Date.now() - startMs,
        });
      });

      dispatchRuntimeEvent(events, 'http:request:received', { request, response });
    }


        let sessionMiddleware = this._sessionMiddleware;

    if (sessionMiddleware === undefined) {
      try {
        // Probe once: if session middleware exists in container, cache it (normalized).
        const sm = this.app.container?.has?.('session.middleware')
          ? this.app.resolve('session.middleware')
          : null;

        sessionMiddleware = this._sessionMiddleware = sm ? normalizeMiddleware(sm) : null;
      } catch {
        sessionMiddleware = this._sessionMiddleware = null;
      }
    } else if (!sessionMiddleware && this.app.container?.has?.('session.middleware')) {
      // If the session provider registers after first request in some setups, re-check.
      try {
        const sm = this.app.resolve('session.middleware');
        sessionMiddleware = this._sessionMiddleware = sm ? normalizeMiddleware(sm) : null;
      } catch {
        // keep cached null
      }
    }


    

        let index = 0;

    // IMPORTANT:
    // `this.middleware` contains object middlewares (e.g. StaticFileMiddleware, JsonParser),
    // so we must run the pre-normalized function wrappers.
    const middleware = (this._global && this._global.length)
      ? this._global
      : this.middleware.map(normalizeMiddleware).filter(Boolean);

    const mLen = middleware.length;


    const baseOnError = this._onError;
    const onError = (err, req = request, res = response) => {
      if (canDispatchRuntimeEvent(events)) {
        dispatchRuntimeEvent(events, 'http:request:failed', { error: err, request: req, response: res });
      }
      return baseOnError(err, req, res);
    };

    const next = (err) => {
      if (err) {
        onError(err, request, response);
        return;
      }

      // Run global middleware stack.
      if (index < mLen) {
        const fn = middleware[index++];
        try {
          fn(request, response, next);
        } catch (e) {
          next(e);
        }
        return;
      }

      // If session middleware is present AND request is not ultra-route, run it.
      // NOTE: Ultra-route logic is resolved after matching.
      const match = this.router.match(rawReq.method, rawReq.url);

      if (!match || !match.handler) {
        rawRes.statusCode = 404;
        rawRes.end(NOT_FOUND);
        return;
      }

      const route = match.handler;
      const params = match.params || EMPTY_PARAMS;

      // Ultra-hot-path: raw route + no middleware => no wrappers beyond what we already made
      const ultra = route._ultra;
      if (ultra) {
        // Mark and dispatch before calling ultra handler
        if (canDispatchRuntimeEvent(events)) {
          dispatchRuntimeEvent(events, 'http:request:dispatching', { request, response, ultra: true });
        }
        ultra(rawReq, rawRes, this.app, params);
        return;
      }

      // Normal route path
      request.params = params;


            const dispatch = () => {
        if (canDispatchRuntimeEvent(events)) {
          dispatchRuntimeEvent(events, 'http:request:dispatching', { request, response, ultra: false });
        }
        this.router.dispatch(request, response, onError);
      };

      // Back-compat default:
      // - If `_usesSession` is undefined, assume TRUE (old kernel behavior = session runs).
      // - Allow explicit opt-out by setting `route._usesSession = false`.
      const shouldRunSession = !!sessionMiddleware && (route?._usesSession !== false);

      if (shouldRunSession) {
        try {
          sessionMiddleware(request, response, (e) => {
            if (e) return onError(e, request, response);
            dispatch();
          });
          return;
        } catch (e) {
          onError(e, request, response);
          return;
        }
      }

      dispatch();

    };

    next();
  }


  /**
   * Fast, non-async entrypoint: avoids per-request Promise creation.
   */


  /**
   * Ultra entrypoint:
   * - Skips ALL global middleware (body parser, static, etc)
   * - Skips session middleware (unless enabled per-route via `.middleware('session')`)
   * - Supports a true "raw" benchmark path for routes marked via `.raw()` / `.ultra()`
   */
   handleUltra(rawReq, rawRes) {
    const app = this.app;

    // 1) Match route (allocation-free match object)
    const match = this.router.match(rawReq.method, rawReq.url);
    if (!match || !match.handler) {
      // Lazy Event Bus discovery (only check until found)
      let events = this._events;
      if (!this._eventsChecked) {
        this._eventsChecked = true;
        if (this.app.container?.has?.('events')) {
          events = this._events = this.app.resolve('events');
        }
      } else if (!events && this.app.container?.has?.('events')) {
        events = this._events = this.app.resolve('events');
      }

      if (events) {
        dispatchRuntimeEvent(events, 'http:route:not_found', rawReq, rawRes);
      }

      rawRes.statusCode = 404;
      rawRes.end(NOT_FOUND);
      return;
    }

    const route = match.handler;
    const params = match.params || EMPTY_PARAMS;

    // Lazy Event Bus discovery (only check until found)
    let events = this._events;
    if (!this._eventsChecked) {
      this._eventsChecked = true;
      if (this.app.container?.has?.('events')) {
        events = this._events = this.app.resolve('events');
      }
    } else if (!events && this.app.container?.has?.('events')) {
      // If Events provider registers after first request in some setups:
      events = this._events = this.app.resolve('events');
    }

    // 2) Ultra-hot-path: raw route + no middleware => no wrappers
    // 2) Ultra v2: precompiled raw dispatch (single property read + call)
    const ultra = route._ultra;
    if (ultra) {
      if (events) {
        const startNs = process.hrtime.bigint();

        const onFinish = () => {
          rawRes.removeListener('close', onClose);
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
          dispatchRuntimeEvent(events, 'http:ultra:raw:finished', rawReq, rawRes, {
            durationMs,
            statusCode: rawRes.statusCode,
          });
        };

        const onClose = () => {
          rawRes.removeListener('finish', onFinish);
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
          dispatchRuntimeEvent(events, 'http:ultra:raw:closed', rawReq, rawRes, {
            durationMs,
            statusCode: rawRes.statusCode,
          });
        };

        rawRes.prependOnceListener('finish', onFinish);
        rawRes.prependOnceListener('close', onClose);

        dispatchRuntimeEvent(events, 'http:ultra:raw:received', rawReq, rawRes, params);
      }

      ultra(rawReq, rawRes, app, params);
      return;
    }

    // 3) Wrapped path (still no global middleware)
    const request = Request.capture(rawReq);
    const response = Response.capture(rawRes, app, request);

    request.app = app;
    request.params = params;
    request.route = route;
    request.routeName = route?.name || null;
    if (rawReq) {
      rawReq.params = params;
      rawReq.route = route;
      rawReq.routeName = request.routeName;
    }

    if (events) {
      const startNs = process.hrtime.bigint();
      const raw = response.raw;

      const onFinish = () => {
        raw.removeListener('close', onClose);
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        dispatchRuntimeEvent(events, 'http:response:finished', request, response, {
          durationMs,
          statusCode: raw.statusCode,
        });
      };

      const onClose = () => {
        raw.removeListener('finish', onFinish);
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        dispatchRuntimeEvent(events, 'http:response:closed', request, response, {
          durationMs,
          statusCode: raw.statusCode,
        });
      };

      // Important: Response.capture already attaches finish/close handlers for pooling.
      // We PREPEND so we run before releaseFromRaw resets pooled objects.
      raw.prependOnceListener('finish', onFinish);
      raw.prependOnceListener('close', onClose);

      dispatchRuntimeEvent(events, 'http:request:received', request, response);
      dispatchRuntimeEvent(events, 'http:ultra:wrapped:received', request, response, params);
    }

    const onError = events
      ? (err, req, res) => {
          dispatchRuntimeEvent(events, 'http:request:error', err, req, res);
          return this._onError(err, req, res);
        }
      : this._onError;

    this.router.runRoute(route, request, response, onError);
  }

}
