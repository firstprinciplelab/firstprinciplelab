'use strict';

// src/http-server/src/context/RequestContext.js

import { AsyncLocalStorage } from 'node:async_hooks';

const SAFE_ID = /^[A-Za-z0-9._~:@+-]+$/;

function createIdFactory() {
  const pid = process.pid.toString(36);
  const boot = Date.now().toString(36);
  let sequence = 0;
  return () => {
    sequence = (sequence + 1) >>> 0;
    return `${pid}-${boot}-${Date.now().toString(36)}-${sequence.toString(36)}`;
  };
}

function parseTraceParent(value) {
  if (typeof value !== 'string') return null;
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i.exec(value.trim());
  if (!match || /^0+$/.test(match[1]) || /^0+$/.test(match[2])) return null;
  return {
    traceId: match[1].toLowerCase(),
    parentId: match[2].toLowerCase(),
    flags: match[3].toLowerCase(),
  };
}

/**
 * Per-request context and cancellation manager.
 *
 * A context object is always created so AbortSignal, request IDs, route metadata,
 * and lifecycle cleanup remain available. AsyncLocalStorage is entered only when
 * explicitly enabled, keeping the compatibility/ultra hot path lightweight.
 */
export class RequestContextManager {
  constructor(options = {}) {
    this.enabled = options.enabled === true || options.asyncLocalStorage === true;
    this.storage = this.enabled ? new AsyncLocalStorage() : null;
    this.createId = typeof options.idFactory === 'function' ? options.idFactory : createIdFactory();
    this.requestIdHeader = options.requestIdHeader === true || options.responseHeader === true;
    this.requestId = {
      header: String(options.requestId?.header || options.header || 'x-request-id').toLowerCase(),
      responseHeader: String(options.requestId?.responseHeader || 'X-Request-Id'),
      trustIncoming: options.requestId?.trustIncoming !== false,
      maxLength: Math.max(16, Number(options.requestId?.maxLength || 128)),
    };
    this._active = new Set();
  }

  configure(options = {}) {
    const enabled = options.enabled === true || options.asyncLocalStorage === true;
    if (enabled && !this.storage) this.storage = new AsyncLocalStorage();
    this.enabled = enabled;
    if (typeof options.idFactory === 'function') this.createId = options.idFactory;
    if ('requestIdHeader' in options) this.requestIdHeader = options.requestIdHeader === true;
    return this;
  }

  create(req, res, extra = {}) {
    const controller = extra.abortController instanceof AbortController
      ? extra.abortController
      : (req?.abortController instanceof AbortController ? req.abortController : new AbortController());
    const startedAtNs = process.hrtime.bigint();
    const id = extra.id || this._requestId(req);
    const startedAt = extra.startedAt ?? Date.now();
    const state = Object.create(null);
    const context = {
      id,
      requestId: id,
      parentId: extra.parentId || null,
      transport: extra.transport || 'http',
      adapter: extra.adapter === true,
      adapterContext: extra.adapterContext ?? null,
      app: req?.app || extra.app || null,
      req,
      res,
      server: extra.server || null,
      serverState: extra.serverState || null,
      createdAt: startedAt,
      startedAt,
      startedAtNs,
      abortController: controller,
      signal: controller.signal,
      route: null,
      routeName: null,
      tenant: extra.tenant ?? null,
      tenantId: extra.tenantId ?? null,
      user: extra.user ?? null,
      userId: extra.userId ?? extra.user?.id ?? null,
      trace: extra.trace || parseTraceParent(req?.headers?.traceparent),
      state,
      get aborted() { return controller.signal.aborted; },
      abort(reason = new Error('Request aborted')) {
        if (!controller.signal.aborted) controller.abort(reason);
      },
      throwIfAborted() {
        if (controller.signal.aborted) throw controller.signal.reason || new Error('Request aborted');
      },
      elapsedMs() {
        return Number(process.hrtime.bigint() - startedAtNs) / 1e6;
      },
      set(key, value) { state[String(key)] = value; return this; },
      get(key, fallback = undefined) {
        const value = state[String(key)];
        return value === undefined ? fallback : value;
      },
      has(key) { return Object.prototype.hasOwnProperty.call(state, String(key)); },
      delete(key) { return delete state[String(key)]; },
      toJSON() {
        return {
          id,
          requestId: id,
          parentId: this.parentId,
          transport: this.transport,
          adapter: this.adapter,
          createdAt: startedAt,
          routeName: this.routeName,
          tenantId: this.tenantId,
          userId: this.userId,
          trace: this.trace,
          aborted: controller.signal.aborted,
          elapsedMs: this.elapsedMs(),
          state: { ...state },
        };
      },
    };

    this.bindRequest(req, res, context);
    this._active.add(context);
    return context;
  }

  // Backward-compatible alias used by lower-level server integrations.
  build(req, res, extra = {}) { return this.create(req, res, extra); }

  bindRequest(req, res, context) {
    req.id = context.id;
    req.context = context;
    // req.abortController = context.abortController;
    // req.signal = context.signal;
        req.abortController = context.abortController;
    // Also support native IncomingMessage instances without a writable signal.
    Object.defineProperty(req, 'signal', {
      value: context.signal,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    if (res) {
      res.context = context;
      if (!res.locals) res.locals = Object.create(null);

      if (this.requestIdHeader && !res.headersSent && !res.hasHeader?.(this.requestId.responseHeader)) {
        res.setHeader?.(this.requestId.responseHeader, context.id);
      }
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return false;
      cleaned = true;
      this._active.delete(context);
      req.off?.('aborted', onAbort);
      res?.off?.('close', onClose);
      res?.off?.('finish', cleanup);
      return true;
    };
    const onAbort = () => context.abort(Object.assign(new Error('Client aborted request'), { code: 'HTTP_CLIENT_ABORTED' }));
    const onClose = () => {
      if (!res.writableFinished) context.abort(Object.assign(new Error('Connection closed before response finished'), { code: 'HTTP_RESPONSE_CLOSED' }));
      cleanup();
    };
    Object.defineProperty(context, 'release', {
      value: cleanup,
      enumerable: false,
      configurable: false,
      writable: false,
    });
    req.once?.('aborted', onAbort);
    res?.once?.('close', onClose);
    res?.once?.('finish', cleanup);
    return context;
  }

  run(context, callback) {
    if (!this.enabled || !this.storage || !context) return callback();
    return this.storage.run(context, callback);
  }

  enter(context) {
    if (this.enabled && this.storage && context) this.storage.enterWith(context);
    return context;
  }

  current() { return this.enabled && this.storage ? this.storage.getStore() || null : null; }
  get() { return this.current(); }

  bind(fn, context = this.current()) {
    if (typeof fn !== 'function') throw new TypeError('RequestContextManager.bind() expects a function');
    if (!this.enabled || !this.storage || !context) return fn;
    return (...args) => this.storage.run(context, () => fn(...args));
  }

  release(context) {
    if (!context) return false;
    if (typeof context.release === 'function') return context.release();
    return this._active.delete(context);
  }

  abortAll(reason = new Error('Application shutting down')) {
    for (const context of this._active) context.abort(reason);
  }

  activeCount() { return this._active.size; }

  disable() {
    this.enabled = false;
    this.storage?.disable?.();
  }

  _requestId(req) {
    if (this.requestId.trustIncoming) {
      const incoming = req?.headers?.[this.requestId.header];
      if (typeof incoming === 'string') {
        const value = incoming.trim();
        if (value && value.length <= this.requestId.maxLength && SAFE_ID.test(value)) return value;
      }
    }
    return this.createId();
  }
}

// Historical name retained for compatibility with early enterprise builds.
export class RequestContextStorage extends RequestContextManager {}

export function createRequestContextStorage(options) { return new RequestContextManager(options); }
export function createRequestContextManager(options) { return new RequestContextManager(options); }
export { parseTraceParent };
