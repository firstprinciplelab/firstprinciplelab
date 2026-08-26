'use strict';

import http from 'node:http';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { RawRequest } from '../http/request.js';
import { RawResponse } from '../http/response.js';
import {
  BadRequestError,
  RequestTimeoutError,
  UriTooLongError,
  ServiceUnavailableError,
} from '../errors/HttpError.js';

function isPromiseLike(value) {
  return value != null && typeof value.then === 'function';
}

function number(value, fallback, minimum = 0) {
  const output = Number(value);
  return Number.isFinite(output) && output >= minimum ? output : fallback;
}

function normalizeOptions(options = {}) {
  const timeouts = options.timeouts || {};
  const limits = options.limits || {};
  const graceful = options.gracefulShutdown || {};
  return {
    https: options.https || options.tls || null,
    maxHeaderSize: number(limits.maxHeaderSize ?? options.maxHeaderSize, undefined),
    maxHeadersCount: number(limits.maxHeadersCount ?? options.maxHeadersCount, 2_000),
    maxRequestTargetBytes: number(limits.maxRequestTargetBytes ?? limits.maxUrlBytes ?? options.maxRequestTargetBytes, 16 * 1024),
    maxPathSegments: number(limits.maxPathSegments ?? options.maxPathSegments, 1_024),
    maxActiveRequests: number(limits.maxActiveRequests ?? options.maxActiveRequests, 0),
    maxConnections: number(limits.maxConnections ?? options.maxConnections, 0),
    maxRequestsPerSocket: number(limits.maxRequestsPerSocket ?? options.maxRequestsPerSocket, 0),

    // Node parser/socket timers.
    requestTimeout: number(timeouts.requestTimeout ?? options.requestTimeout, 300_000),
    headersTimeout: number(timeouts.headersTimeout ?? options.headersTimeout, 60_000),
    keepAliveTimeout: number(timeouts.keepAliveTimeout ?? options.keepAliveTimeout, 5_000),
    socketTimeout: number(timeouts.socketTimeout ?? options.socketTimeout, 0),
    connectionsCheckingInterval: number(timeouts.connectionsCheckingInterval ?? options.connectionsCheckingInterval, 30_000),

    // Application handler deadline. Disabled by default for v1 compatibility.
    handlerTimeout: number(timeouts.handlerTimeout ?? timeouts.deadline ?? options.handlerTimeout, 0),
    timeoutDestroyDelay: number(timeouts.timeoutDestroyDelay ?? options.timeoutDestroyDelay, 1_000),

    gracefulTimeoutMs: number(graceful.timeoutMs ?? options.gracefulTimeoutMs, 30_000),
    rejectNewRequestsWhileDraining: options.rejectNewRequestsWhileDraining !== false,
    retryAfterSeconds: number(graceful.retryAfterSeconds ?? options.retryAfterSeconds, 1),
    closeUpgrades: graceful.closeUpgrades !== false,
    forceClose: graceful.force !== false,

    insecureHTTPParser: options.insecureHTTPParser === true,
    joinDuplicateHeaders: options.joinDuplicateHeaders === true,
    requireHostHeader: options.requireHostHeader === true,
    noDelay: options.noDelay !== false,
    clientError: options.clientError,
    checkContinue: options.checkContinue,
    onRequestRejected: options.onRequestRejected,
    fastPath: options.fastPath === true,
    externalTransport: options.externalTransport === true,
  };
}

function activeRequestCount(state) {
  return state.requests.size + state.fastActiveRequests;
}

function countBytes(chunk, encoding) {
  if (chunk == null) return 0;
  if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array) return chunk.byteLength;
  return Buffer.byteLength(String(chunk), typeof encoding === 'string' ? encoding : undefined);
}

function attachByteCounter(res) {
  if (res._rawnodeByteCounterAttached) return;
  res._rawnodeByteCounterAttached = true;
  res._rawnodeBytesWritten = 0;
  res._rawnodeFirstWriteAt = null;
  const markFirstWrite = () => {
    if (res._rawnodeFirstWriteAt == null) res._rawnodeFirstWriteAt = performance.now();
  };
  const write = res.write;
  const end = res.end;
  const writeHead = res.writeHead;
  const flushHeaders = res.flushHeaders;
  res.writeHead = function countedWriteHead(...args) {
    markFirstWrite();
    return writeHead.apply(this, args);
  };
  if (typeof flushHeaders === 'function') {
    res.flushHeaders = function countedFlushHeaders(...args) {
      markFirstWrite();
      return flushHeaders.apply(this, args);
    };
  }
  res.write = function countedWrite(chunk, encoding, callback) {
    markFirstWrite();
    this._rawnodeBytesWritten += countBytes(chunk, encoding);
    return write.call(this, chunk, encoding, callback);
  };
  res.end = function countedEnd(chunk, encoding, callback) {
    markFirstWrite();
    this._rawnodeBytesWritten += countBytes(chunk, encoding);
    return end.call(this, chunk, encoding, callback);
  };
}

function applyDecorators(target, decorators, req, res) {
  for (const [name, descriptor] of decorators || []) {
    if (name in target) continue;
    const value = typeof descriptor.value === 'function' && descriptor.factory === true
      ? descriptor.value(req, res)
      : descriptor.value;
    Object.defineProperty(target, name, {
      configurable: descriptor.configurable !== false,
      enumerable: descriptor.enumerable === true,
      writable: descriptor.writable !== false,
      value,
    });
  }
}

function prepareRequest(app, req, res) {
  req.res = res;
  res.req = req;
  req.app = app;
  res.app = app;
  if (!res.locals) res.locals = Object.create(null);
  attachByteCounter(res);
  applyDecorators(req, app?._requestDecorators, req, res);
  applyDecorators(res, app?._responseDecorators, req, res);
}

function requestTargetError(req, options) {
  const url = String(req.url || '/');
  if (options.maxRequestTargetBytes > 0 && Buffer.byteLength(url) > options.maxRequestTargetBytes) {
    return new UriTooLongError('Request target is too long', {
      code: 'HTTP_REQUEST_TARGET_LIMIT',
      details: { limitBytes: options.maxRequestTargetBytes },
    });
  }
  if (options.maxPathSegments > 0) {
    const query = url.indexOf('?');
    const pathname = query === -1 ? url : url.slice(0, query);
    let segments = 0;
    for (let index = 0; index < pathname.length; index++) if (pathname.charCodeAt(index) === 47) segments++;
    if (segments > options.maxPathSegments) {
      return new BadRequestError('Request path has too many segments', {
        code: 'HTTP_PATH_SEGMENT_LIMIT',
        details: { maxPathSegments: options.maxPathSegments },
      });
    }
  }
  const hostRequiredByVersion = req.httpVersionMajor > 1 || (req.httpVersionMajor === 1 && req.httpVersionMinor >= 1);
  if (options.requireHostHeader && !req.headers?.host && hostRequiredByVersion) {
    return new BadRequestError('Host header is required', { code: 'HTTP_HOST_REQUIRED' });
  }
  return null;
}

function sendRejection(app, req, res, error, options) {
  res.setHeader('Connection', 'close');
  if (error.status === 503) res.setHeader('Retry-After', String(Math.max(1, options.retryAfterSeconds)));
  if (typeof options.onRequestRejected === 'function') {
    try {
      const result = options.onRequestRejected(error, req, res);
      if (isPromiseLike(result)) result.catch((cause) => app?._onLateError?.(cause, req, res));
      if (result !== undefined || res.writableEnded) return;
    } catch (cause) {
      return app?._onError?.(cause, req, res);
    }
  }
  if (app?._onError) return app._onError(error, req, res);
  res.statusCode = error.status || 500;
  res.end(error.expose ? error.message : http.STATUS_CODES[res.statusCode]);
}

function createRequestHandler(app, serverState, options, getServer) {
  return function requestHandler(req, res) {
    prepareRequest(app, req, res);

    // Create correlation, cancellation and metrics state before policy checks so
    // overload/drain/target-limit rejections are observable just like accepted
    // requests. Rejected requests are intentionally not inserted into the active
    // request map, otherwise they would distort maxActiveRequests accounting.
    const startedAt = performance.now();
    const context = app?._beginRequest?.(req, res, {
      server: getServer(),
      serverState,
      transport: 'http',
    }) || null;
    serverState.requestsStarted++;

    const rejectEarly = (error) => {
      let finalized = false;
      const finalize = (event) => {
        if (finalized) return;
        finalized = true;
        serverState.requestsFinished++;
        const aborted = event === 'aborted' || (event === 'close' && !res.writableFinished);
        if (aborted) serverState.requestsAborted++;
        app?._finishRequest?.(req, res, {
          event,
          error,
          aborted,
          rejected: true,
          durationMs: performance.now() - startedAt,
          responseBytes: res._rawnodeBytesWritten,
        });
      };
      res.once('finish', () => finalize('finish'));
      res.once('close', () => finalize('close'));
      req.once('aborted', () => {
        context?.abort?.(Object.assign(new Error('Client aborted rejected request'), {
          code: 'HTTP_CLIENT_ABORTED',
          cause: error,
        }));
        finalize('aborted');
      });
      return sendRejection(app, req, res, error, options);
    };

    if (serverState.draining && options.rejectNewRequestsWhileDraining) {
      return rejectEarly(new ServiceUnavailableError('Server is draining', {
        code: 'HTTP_SERVER_DRAINING',
        retryAfter: options.retryAfterSeconds,
      }));
    }
    if (options.maxActiveRequests > 0 && serverState.requests.size >= options.maxActiveRequests) {
      return rejectEarly(new ServiceUnavailableError('Server is at request capacity', {
        code: 'HTTP_REQUEST_CAPACITY',
        retryAfter: options.retryAfterSeconds,
      }));
    }
    const targetError = requestTargetError(req, options);
    if (targetError) return rejectEarly(targetError);

    const record = {
      req,
      res,
      context,
      startedAt,
      finalized: false,
      timedOut: false,
      timer: null,
      destroyTimer: null,
      error: null,
    };
    serverState.requests.set(req, record);

    const finalize = (event, error = null) => {
      if (record.finalized) return;
      record.finalized = true;
      record.error = error || record.error;
      if (record.timer) clearTimeout(record.timer);
      if (record.destroyTimer) clearTimeout(record.destroyTimer);
      serverState.requests.delete(req);
      serverState.requestsFinished++;
      const aborted = event === 'aborted' || (event === 'close' && !res.writableFinished);
      if (aborted) serverState.requestsAborted++;
      app?._finishRequest?.(req, res, {
        event,
        error: record.error,
        aborted,
        timeout: record.timedOut,
        durationMs: performance.now() - startedAt,
        responseBytes: res._rawnodeBytesWritten,
      });
      if (serverState.requests.size === 0) {
        if (serverState.draining) getServer()?.closeIdleConnections?.();
        serverState.events.emit('idle');
      }
    };

    res.once('finish', () => finalize('finish'));
    res.once('close', () => finalize('close'));
    req.once('aborted', () => {
      const error = Object.assign(new Error('Client aborted request'), { code: 'HTTP_CLIENT_ABORTED' });
      context?.abort?.(error);
      finalize('aborted', error);
    });

    if (options.handlerTimeout > 0) {
      record.timer = setTimeout(() => {
        if (record.finalized) return;
        record.timedOut = true;
        serverState.requestsTimedOut++;
        const error = new RequestTimeoutError(`Request exceeded ${options.handlerTimeout}ms`, {
          code: 'HTTP_HANDLER_TIMEOUT',
          details: { timeoutMs: options.handlerTimeout, requestId: req.id },
        });
        record.error = error;
        context?.abort?.(error);
        const hook = app?._hooks?.run?.('onTimeout', req, res, error);
        if (isPromiseLike(hook)) hook.catch((cause) => app?._onLateError?.(cause, req, res));
        if (!res.headersSent && !res.writableEnded) app?._onError?.(error, req, res);
        if (!res.writableEnded && options.timeoutDestroyDelay > 0) {
          record.destroyTimer = setTimeout(() => res.destroy(error), options.timeoutDestroyDelay);
          record.destroyTimer.unref?.();
        }
      }, options.handlerTimeout);
      record.timer.unref?.();
    }

    try {
      const result = app.handle(req, res);
      if (isPromiseLike(result)) {
        result.catch((error) => {
          record.error = error;
          if (res.writableEnded) app?._onLateError?.(error, req, res);
          else app?._onError?.(error, req, res);
        });
      }
    } catch (error) {
      record.error = error;
      app?._onError?.(error, req, res);
    }
  };
}

/**
 * Lightweight managed handler used only by the explicit ultra profile.
 *
 * It retains accurate drain/health counters and native error propagation, but
 * deliberately omits contexts, byte interception, request maps, policy checks,
 * and per-request diagnostics that the profile has disabled.
 */
function createFastRequestHandler(app, serverState) {
  return function fastRequestHandler(req, res) {
    serverState.requestsStarted++;
    serverState.fastActiveRequests++;
    let finalized = false;

    const finalize = (event) => {
      if (finalized) return;
      finalized = true;
      res.off('finish', onFinish);
      res.off('close', onClose);
      serverState.fastActiveRequests = Math.max(0, serverState.fastActiveRequests - 1);
      serverState.requestsFinished++;
      if (event === 'close' && !res.writableFinished) serverState.requestsAborted++;
      if (activeRequestCount(serverState) === 0) serverState.events.emit('idle');
    };
    const onFinish = () => finalize('finish');
    const onClose = () => finalize('close');
    res.once('finish', onFinish);
    res.once('close', onClose);

    try {
      const result = app.handle(req, res);
      if (isPromiseLike(result)) {
        result.catch((error) => {
          serverState.lastError = { timestamp: Date.now(), code: error?.code, message: error?.message };
          if (res.writableEnded) app?._onLateError?.(error, req, res);
          else app?._errorHandler?.(error, req, res);
        });
      }
    } catch (error) {
      serverState.lastError = { timestamp: Date.now(), code: error?.code, message: error?.message };
      if (res.writableEnded) app?._onLateError?.(error, req, res);
      else app?._errorHandler?.(error, req, res);
    }
  };
}

function makeServer(app, options, handler) {
  const nativeOptions = {
    IncomingMessage: RawRequest,
    ServerResponse: RawResponse,
    insecureHTTPParser: options.insecureHTTPParser,
    joinDuplicateHeaders: options.joinDuplicateHeaders,
  };
  if (options.maxHeaderSize) nativeOptions.maxHeaderSize = options.maxHeaderSize;
  return options.https
    ? https.createServer({ ...options.https, ...nativeOptions }, handler)
    : http.createServer(nativeOptions, handler);
}

function waitForEvent(emitter, event) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      emitter.off(event, onEvent);
      emitter.off('error', onError);
    };
    const onEvent = (...args) => { cleanup(); resolve(args); };
    const onError = (error) => { cleanup(); reject(error); };
    emitter.once(event, onEvent);
    emitter.once('error', onError);
  });
}

/**
 * Create a managed native HTTP/1.1 or HTTPS server while preserving Node's
 * Server API and RawNode's historical `app.listen()` return value.
 */
export function createHttp1Server(app, inputOptions = {}) {
  const options = normalizeOptions(inputOptions);
  const state = {
    draining: false,
    closed: false,
    closePromise: null,
    drainNotified: false,
    closeNotified: false,
    sockets: new Set(),
    upgrades: new Set(),
    requests: new Map(),
    fastActiveRequests: 0,
    requestTracking: 'full',
    fastPathRequests: 0,
    fullPathRequests: 0,
    events: new EventEmitter(),
    startedAt: Date.now(),
    requestsStarted: 0,
    requestsFinished: 0,
    requestsAborted: 0,
    requestsTimedOut: 0,
    externalListening: false,
    externalAddress: null,
    lastError: null,
  };

  let server = null;
  const useFastPath = options.fastPath
    && app?._fastRequestPath === true
    && options.maxActiveRequests === 0
    && options.handlerTimeout === 0
    && options.maxRequestTargetBytes === 0
    && options.maxPathSegments === 0
    && options.requireHostHeader !== true
    && options.rejectNewRequestsWhileDraining === false
    && typeof options.onRequestRejected !== 'function';
  state.requestTracking = useFastPath ? 'lightweight' : 'full';
  const fullHandler = createRequestHandler(app, state, options, () => server);
  const fastHandler = useFastPath ? createFastRequestHandler(app, state) : null;
  const handler = fastHandler
    ? (req, res) => {
        if (app?._fastRequestPath === true && app?._ready === true) {
          state.fastPathRequests++;
          return fastHandler(req, res);
        }
        state.fullPathRequests++;
        return fullHandler(req, res);
      }
    : (req, res) => {
        state.fullPathRequests++;
        return fullHandler(req, res);
      };
  server = makeServer(app, options, handler);

  server.requestTimeout = options.requestTimeout;
  server.headersTimeout = options.requestTimeout > 0
    ? Math.min(options.headersTimeout, options.requestTimeout)
    : options.headersTimeout;
  server.keepAliveTimeout = options.keepAliveTimeout;
  server.timeout = options.socketTimeout;
  if ('connectionsCheckingInterval' in server) server.connectionsCheckingInterval = options.connectionsCheckingInterval;
  server.maxRequestsPerSocket = options.maxRequestsPerSocket;
  server.maxHeadersCount = options.maxHeadersCount;
  if (options.maxConnections > 0) server.maxConnections = options.maxConnections;

  server.on('connection', (socket) => {
    state.sockets.add(socket);
    app?._metrics?.connectionOpened?.();
    if (options.noDelay) socket.setNoDelay?.(true);
    socket.once('close', () => {
      state.sockets.delete(socket);
      state.upgrades.delete(socket);
      app?._metrics?.connectionClosed?.();
    });
  });

  server.on('clientError', (error, socket) => {
    state.lastError = { timestamp: Date.now(), code: error?.code, message: error?.message };
    app?._recordDiagnostic?.({ type: 'http-client-error', error, level: 'warn' });
    if (typeof options.clientError === 'function') {
      try { return options.clientError(error, socket, server); }
      catch (cause) { socket.destroy(cause); return; }
    }
    if (!socket.writable || socket.destroyed) return socket.destroy();
    const status = error?.code === 'HPE_HEADER_OVERFLOW' ? 431 : 400;
    const reason = status === 431 ? 'Request Header Fields Too Large' : 'Bad Request';
    try { socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); }
    catch { socket.destroy(); }
  });

  if (typeof options.checkContinue === 'function') {
    server.on('checkContinue', async (req, res) => {
      prepareRequest(app, req, res);
      try {
        const allowed = await options.checkContinue(req, res, server);
        if (allowed === false || res.writableEnded) return;
        res.writeContinue();
        handler(req, res);
      } catch (error) {
        if (!res.headersSent) res.statusCode = error?.status || error?.statusCode || 417;
        if (!res.writableEnded) res.end();
      }
    });
  }

  const upgradeHandlers = [];
  server.registerUpgrade = (path, upgradeHandler, registration = {}) => {
    if (typeof path === 'function') {
      registration = upgradeHandler || {};
      upgradeHandler = path;
      path = '*';
    }
    if (typeof upgradeHandler !== 'function') throw new TypeError('Upgrade handler must be a function');
    const record = {
      path: String(path || '*'),
      handler: upgradeHandler,
      priority: Number(registration.priority) || 0,
      predicate: typeof registration.predicate === 'function' ? registration.predicate : null,
    };
    upgradeHandlers.push(record);
    upgradeHandlers.sort((a, b) => b.priority - a.priority);
    return () => {
      const index = upgradeHandlers.indexOf(record);
      if (index !== -1) upgradeHandlers.splice(index, 1);
    };
  };
  server.useUpgrade = (handler, registration) => server.registerUpgrade('*', handler, registration);
  server.registerUpgradedSocket = (socket) => {
    state.upgrades.add(socket);
    socket.once?.('close', () => state.upgrades.delete(socket));
    return socket;
  };

  server.on('upgrade', (req, socket, head) => {
    if (state.draining) return socket.destroy();
    req.app = app;
    const rawUrl = String(req.url || '/');
    const queryIndex = rawUrl.indexOf('?');
    const pathname = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
    let selected = null;
    for (const record of upgradeHandlers) {
      if (record.path !== '*' && record.path !== pathname) continue;
      if (record.predicate && !record.predicate(req, socket, head)) continue;
      selected = record;
      break;
    }
    if (!selected) return socket.destroy();

    const context = app?._contextManager?.create?.(req, null, {
      app,
      server,
      serverState: state,
      transport: 'upgrade',
    });
    server.registerUpgradedSocket(socket);
    const release = () => app?._contextManager?.release?.(context);
    socket.once('close', release);
    try {
      const dispatch = () => selected.handler(req, socket, head, server);
      const result = app?._contextManager?.run
        ? app._contextManager.run(context, dispatch)
        : dispatch();
      if (isPromiseLike(result)) result.catch((error) => socket.destroy(error));
    } catch (error) {
      socket.destroy(error);
    }
  });

  const notifyDrain = () => {
    if (state.drainNotified) return;
    state.drainNotified = true;
    app?._onServerDrain?.(server);
  };
  const notifyClosed = () => {
    if (state.closeNotified) return;
    state.closeNotified = true;
    state.closed = true;
    state.draining = true;
    state.externalListening = false;
    state.externalAddress = null;
    state.events.emit('closed');
    app?._onServerClosed?.(server);
  };

  server.isDraining = () => state.draining;
  Object.defineProperties(server, {
    activeRequests: { enumerable: true, get: () => activeRequestCount(state) },
    activeConnections: { enumerable: true, get: () => state.sockets.size },
    activeUpgrades: { enumerable: true, get: () => state.upgrades.size },
    draining: { enumerable: true, get: () => state.draining },
  });

  server.health = () => ({
    ok: !state.closed,
    live: !state.closed,
    ready: (server.listening || state.externalListening) && !state.draining && !state.closed,
    draining: state.draining,
    listening: server.listening || state.externalListening,
    nativeListening: server.listening,
    externalTransport: options.externalTransport,
    externalAddress: state.externalAddress,
    activeRequests: activeRequestCount(state),
    activeConnections: state.sockets.size,
    activeUpgrades: state.upgrades.size,
    uptimeMs: Date.now() - state.startedAt,
  });

  server.diagnostics = () => ({
    ...server.health(),
    createdAt: state.startedAt,
    requestsStarted: state.requestsStarted,
    requestsFinished: state.requestsFinished,
    requestsAborted: state.requestsAborted,
    requestsTimedOut: state.requestsTimedOut,
    requestTracking: state.requestTracking,
    fastPathEligible: !!fastHandler,
    fastPathActive: !!fastHandler && app?._fastRequestPath === true && app?._ready === true,
    requestPathCounts: {
      lightweight: state.fastPathRequests,
      full: state.fullPathRequests,
    },
    lastError: state.lastError,
    options: {
      ...options,
      https: !!options.https,
      clientError: typeof options.clientError === 'function',
      checkContinue: typeof options.checkContinue === 'function',
    },
  });

  server.beginDrain = () => {
    if (!state.draining) {
      state.draining = true;
      notifyDrain();
      server.closeIdleConnections?.();
    }
    return server;
  };

  server.gracefulClose = (graceOptions = {}) => {
    if (state.closePromise) return state.closePromise;
    if (state.closed) return Promise.resolve(server.diagnostics());
    server.beginDrain();

    const timeoutMs = number(graceOptions.timeoutMs, options.gracefulTimeoutMs);
    const force = graceOptions.force ?? options.forceClose;
    const closeUpgrades = graceOptions.closeUpgrades ?? options.closeUpgrades;

    state.closePromise = (async () => {
      let closeError = null;
      const closePromise = options.externalTransport
        ? Promise.resolve()
        : new Promise((resolve) => {
            if (!server.listening) return resolve();
            server.close((error) => { closeError = error || null; resolve(); });
          });
      const idlePromise = activeRequestCount(state) === 0
        ? Promise.resolve()
        : new Promise((resolve) => state.events.once('idle', resolve));

      let timedOut = false;
      let timeoutHandle = null;
      const timeoutPromise = timeoutMs > 0
        ? new Promise((resolve) => {
            timeoutHandle = setTimeout(() => { timedOut = true; resolve(); }, timeoutMs);
            timeoutHandle.unref?.();
          })
        : new Promise(() => {});

      await Promise.race([Promise.all([closePromise, idlePromise]), timeoutPromise]);
      if (timeoutHandle) clearTimeout(timeoutHandle);

      if (timedOut) {
        const error = new ServiceUnavailableError('Server shutdown deadline exceeded', {
          code: 'HTTP_SHUTDOWN_TIMEOUT',
          details: {
            timeoutMs,
            activeRequests: activeRequestCount(state),
            activeConnections: state.sockets.size,
            activeUpgrades: state.upgrades.size,
            forced: !!force,
          },
        });

        if (!force) throw error;

        for (const record of state.requests.values()) record.context?.abort?.(error);
        if (closeUpgrades) for (const socket of state.upgrades) socket.destroy(error);
        server.closeAllConnections?.();
        for (const socket of state.sockets) socket.destroy(error);
      } else if (closeUpgrades && activeRequestCount(state) === 0) {
        for (const socket of state.upgrades) socket.end?.();
      }

      await closePromise;
      notifyClosed();
      if (closeError) throw closeError;
      return server.diagnostics();
    })();
    server._rawnodeClosePromise = state.closePromise;
    return state.closePromise;
  };
  server.closeGracefully = server.gracefulClose;
  server.drain = server.gracefulClose;
  server.waitForIdle = (timeoutMs = 0) => {
    if (activeRequestCount(state) === 0) return Promise.resolve(server);
    const idle = new Promise((resolve) => state.events.once('idle', () => resolve(server)));
    if (!(Number(timeoutMs) > 0)) return idle;
    return Promise.race([
      idle,
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new RequestTimeoutError('Timed out waiting for server to become idle', {
          code: 'HTTP_IDLE_WAIT_TIMEOUT',
          details: { timeoutMs: Number(timeoutMs) },
        })), Number(timeoutMs));
        timer.unref?.();
      }),
    ]);
  };
  server.markExternalListening = (address = null) => {
    if (!options.externalTransport) throw new TypeError('markExternalListening() requires externalTransport: true');
    if (state.closed) throw new ServiceUnavailableError('HTTP server is closed', { code: 'HTTP_SERVER_CLOSED' });
    state.externalListening = true;
    state.externalAddress = address && typeof address === 'object' ? { ...address } : address;
    state.events.emit('externalListening', state.externalAddress);
    server.emit('externalListening', state.externalAddress);
    app?._onServerReady?.(server);
    return server;
  };
  server.clearExternalListening = () => {
    state.externalListening = false;
    state.externalAddress = null;
    return server;
  };
  server.whenListening = () => (server.listening || state.externalListening)
    ? Promise.resolve(server)
    : (options.externalTransport
        ? waitForEvent(server, 'externalListening').then(() => server)
        : waitForEvent(server, 'listening').then(() => server));
  server.ready = () => Promise.all([server.whenListening(), app?.ready?.()]).then(() => server);
  server.reloadTls = (tlsOptions) => {
    if (typeof server.setSecureContext !== 'function') throw new TypeError('TLS context reload is available only on HTTPS servers');
    server.setSecureContext(tlsOptions);
    return server;
  };
  server._rawnodeState = state;

  server.once('listening', () => app?._onServerReady?.(server));
  server.once('close', notifyClosed);

  app?._servers?.add?.(server);
  return server;
}
