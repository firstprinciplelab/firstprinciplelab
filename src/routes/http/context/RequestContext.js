'use strict';

import { safeResolve, configGet, parseDurationMs } from '../support/config.js';

function makeIdFactory() {
  const pid = process.pid.toString(36);
  const boot = Date.now().toString(36);
  let seq = 0;
  return () => `${pid}-${boot}-${Date.now().toString(36)}-${((seq = (seq + 1) >>> 0)).toString(36)}`;
}

const nextId = makeIdFactory();

function normalizeHeaderName(value) {
  const name = String(value || 'x-request-id').trim() || 'x-request-id';
  return name.toLowerCase();
}

export class RequestContextFactory {
  constructor(app, options = {}) {
    this.app = app;
    this.options = options;
    this.idFactory = typeof options.idFactory === 'function' ? options.idFactory : nextId;
    this._headerName = null;
    this._headerLower = null;
    this._exposeHeader = true;
    this._timeoutMs = null;
  }

  config() {
    return safeResolve(this.app, 'config', null);
  }

  headerConfig() {
    if (this._headerName) {
      return { headerName: this._headerName, headerLower: this._headerLower, exposeHeader: this._exposeHeader };
    }

    const config = this.config();
    const headerName = this.options.headerName ||
      configGet(config, 'http.context.header') ||
      configGet(config, 'events.context.header') ||
      configGet(config, 'app.events.context.header') ||
      'x-request-id';

    const exposeHeader = this.options.exposeHeader ??
      configGet(config, 'http.context.exposeHeader') ??
      configGet(config, 'events.context.exposeHeader') ??
      configGet(config, 'app.events.context.exposeHeader') ??
      true;

    this._headerName = normalizeHeaderName(headerName);
    this._headerLower = this._headerName.toLowerCase();
    this._exposeHeader = exposeHeader !== false;
    return { headerName: this._headerName, headerLower: this._headerLower, exposeHeader: this._exposeHeader };
  }

  defaultTimeoutMs() {
    if (this._timeoutMs !== null) return this._timeoutMs;
    const config = this.config();
    this._timeoutMs = parseDurationMs(
      this.options.timeoutMs ?? configGet(config, 'http.timeout.request') ?? configGet(config, 'http.requestTimeoutMs'),
      0,
    );
    return this._timeoutMs;
  }

  create(rawReq, rawRes, events = null) {
    const { headerName, headerLower, exposeHeader } = this.headerConfig();
    const inherited = rawReq?.__rawnodeContext?.id || rawReq?.__rawnodeContextId || null;
    const inbound = rawReq?.headers?.[headerLower];
    const id = inherited || (typeof inbound === 'string' && inbound.length > 0 ? inbound : this.idFactory());

    const abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const startNs = process.hrtime.bigint();

    const ctx = {
      id,
      parentId: null,
      transport: 'http',
      method: rawReq?.method || '',
      url: rawReq?.url || '',
      path: '',
      route: null,
      routeName: null,
      params: null,
      tenant: null,
      guard: null,
      user: null,
      ip: rawReq?.socket?.remoteAddress || null,
      ips: [],
      protocol: rawReq?.socket?.encrypted ? 'https' : 'http',
      userAgent: rawReq?.headers?.['user-agent'] || null,
      startNs,
      startedAt: Date.now(),
      abortController,
      signal: abortController?.signal || null,
      timedOut: false,
      closed: false,
      finished: false,
      events,
      meta: Object.create(null),
      elapsedMs() {
        return Number(process.hrtime.bigint() - startNs) / 1e6;
      },
      abort(reason) {
        try { abortController?.abort?.(reason); } catch {}
      },
      setRoute(route, params) {
        this.route = route || null;
        this.routeName = route?.name || null;
        this.params = params || null;
        this.path = route?.path || this.path;
      },
    };

    if (exposeHeader && rawRes && !rawRes.headersSent) {
      try { rawRes.setHeader(headerName, id); } catch {}
    }

    const onFinish = () => { ctx.finished = true; cleanup(); };
    const onClose = () => { ctx.closed = true; ctx.abort(new Error('HTTP connection closed')); cleanup(); };
    const cleanup = () => {
      try { rawRes?.removeListener?.('finish', onFinish); } catch {}
      try { rawRes?.removeListener?.('close', onClose); } catch {}
      if (ctx._timer) clearTimeout(ctx._timer);
      ctx._timer = null;
    };

    rawRes?.once?.('finish', onFinish);
    rawRes?.once?.('close', onClose);

    const timeoutMs = this.defaultTimeoutMs();
    if (timeoutMs > 0) {
      ctx._timer = setTimeout(() => {
        ctx.timedOut = true;
        ctx.abort(new Error(`HTTP request timed out after ${timeoutMs}ms`));
        if (rawRes && !rawRes.headersSent && !rawRes.writableEnded) {
          try {
            rawRes.statusCode = 408;
            rawRes.setHeader('Content-Type', 'application/json; charset=utf-8');
            rawRes.end('{"ok":false,"error":{"code":"REQUEST_TIMEOUT","status":408,"message":"Request Timeout"}}');
          } catch {}
        }
      }, timeoutMs);
      ctx._timer.unref?.();
    }

    return ctx;
  }

  attach(req, res, ctx, route = null, params = null) {
    if (!req || !ctx) return ctx;
    ctx.path = typeof req.path === 'function' ? req.path() : (req.url || '');
    if (route) ctx.setRoute(route, params);
    req.context = ctx;
    req.id = ctx.id;
    req.signal = ctx.signal;
    req.abortController = ctx.abortController;
    if (res) {
      res.context = ctx;
      res.locals = res.locals && typeof res.locals === 'object' ? res.locals : Object.create(null);
      res.locals.requestId = ctx.id;
    }
    return ctx;
  }
}


