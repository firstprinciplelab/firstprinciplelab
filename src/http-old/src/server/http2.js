'use strict';

import http2 from 'node:http2';
import { once } from 'node:events';
import { dispatchFetch } from '../adapters/fetch.js';
import { createNodeHandler } from '../adapters/node.js';
import { PayloadTooLargeError, ServiceUnavailableError } from '../errors/HttpError.js';

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade',
]);
const NO_BODY_METHODS = new Set(['GET', 'HEAD']);

/**
 * Separate, bounded HTTP/2 adapter.
 *
 * HTTP/2 requests are bridged through the WHATWG adapter, deliberately keeping
 * all HTTP/2 compatibility code out of the native HTTP/1 request hot path.
 * Responses are streamed from the returned Response object with backpressure.
 */
export function createHttp2Server(app, options = {}) {
  if (!app || typeof app.handle !== 'function') {
    throw new TypeError('createHttp2Server(app) requires a RawNode application.');
  }

  const tls = options.https || options.tls || (options.key || options.cert ? options : null);
  const serverOptions = sanitizeServerOptions(options, tls);
  const server = tls
    ? http2.createSecureServer({ ...tls, ...serverOptions, allowHTTP1: options.allowHTTP1 !== false })
    : http2.createServer(serverOptions);

  const state = {
    createdAt: Date.now(),
    draining: false,
    closed: false,
    sessions: new Set(),
    streams: new Set(),
    requestsStarted: 0,
    requestsFinished: 0,
    rejected: 0,
    errors: 0,
    closePromise: null,
  };
  const maxBodyBytes = Math.max(0, Number(options.maxBodyBytes ?? 8 * 1024 * 1024));
  const maxResponseBytes = Math.max(0, Number(options.maxResponseBytes ?? 8 * 1024 * 1024));
  const maxActiveStreams = Math.max(0, Number(options.maxActiveStreams ?? 0));
  const retryAfterSeconds = Math.max(0, Number(options.retryAfterSeconds ?? 1));

  server.on('session', (session) => {
    state.sessions.add(session);
    app._metrics?.connectionOpened?.();
    session.once('close', () => {
      state.sessions.delete(session);
      app._metrics?.connectionClosed?.();
    });
  });

  server.on('stream', (stream, headers) => {
    if (state.draining || (maxActiveStreams > 0 && state.streams.size >= maxActiveStreams)) {
      state.rejected++;
      stream.respond({ ':status': 503, 'retry-after': String(retryAfterSeconds), 'content-type': 'application/problem+json; charset=utf-8' });
      stream.end(JSON.stringify({ status: 503, code: 'HTTP2_SERVER_BUSY', title: 'Service Unavailable' }));
      return;
    }

    state.streams.add(stream);
    state.requestsStarted++;
    const finish = () => {
      if (!state.streams.delete(stream)) return;
      state.requestsFinished++;
    };
    stream.once('close', finish);

    void handleStream(app, stream, headers, { ...options, maxBodyBytes }).catch((error) => {
      state.errors++;
      app._recordDiagnostic?.({ type: 'http2-stream-error', error, level: 'error' });
      if (stream.destroyed || stream.closed) return;
      const status = Number(error?.status || error?.statusCode || 500);
      try {
        if (!stream.headersSent) stream.respond({ ':status': status, 'content-type': 'application/problem+json; charset=utf-8' });
        stream.end(JSON.stringify({ status, code: error?.code || 'HTTP2_INTERNAL_ERROR', title: status >= 500 ? 'Internal Server Error' : error.message }));
      } catch { stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR); }
    });
  });

  if (tls && options.allowHTTP1 !== false) {
    const nodeHandler = createNodeHandler(app);
    server.on('request', (req, res) => {
      if (Number(req.httpVersionMajor) >= 2) return;
      nodeHandler(req, res);
    });
  }

  Object.defineProperties(server, {
    activeStreams: { enumerable: true, get: () => state.streams.size },
    activeSessions: { enumerable: true, get: () => state.sessions.size },
    draining: { enumerable: true, get: () => state.draining },
  });

  server.health = () => ({
    ok: !state.closed,
    live: !state.closed,
    ready: server.listening && !state.draining && !state.closed,
    listening: server.listening,
    draining: state.draining,
    activeStreams: state.streams.size,
    activeSessions: state.sessions.size,
    uptimeMs: Date.now() - state.createdAt,
  });
  server.diagnostics = () => ({
    ...server.health(),
    requestsStarted: state.requestsStarted,
    requestsFinished: state.requestsFinished,
    rejected: state.rejected,
    errors: state.errors,
    secure: !!tls,
    allowHTTP1: !!tls && options.allowHTTP1 !== false,
    maxBodyBytes,
    maxResponseBytes,
    maxActiveStreams,
  });
  server.beginDrain = () => {
    if (state.draining) return server;
    state.draining = true;
    for (const session of state.sessions) {
      try { session.goaway(http2.constants.NGHTTP2_NO_ERROR); } catch {}
    }
    app._onServerDrain?.(server);
    return server;
  };
  server.gracefulClose = (closeOptions = {}) => {
    if (state.closePromise) return state.closePromise;
    if (state.closed) return Promise.resolve(server.diagnostics());
    server.beginDrain();
    const timeoutMs = Math.max(0, Number(closeOptions.timeoutMs ?? options.gracefulTimeoutMs ?? 30_000));
    const force = closeOptions.force ?? true;

    state.closePromise = (async () => {
      const nativeClose = new Promise((resolve) => {
        if (!server.listening) return resolve();
        server.close(() => resolve());
      });
      const idle = waitForIdle(state);
      let timeout = null;
      const deadline = timeoutMs > 0
        ? new Promise((resolve) => {
            timeout = setTimeout(() => resolve('timeout'), timeoutMs);
            timeout.unref?.();
          })
        : new Promise(() => {});
      const outcome = await Promise.race([Promise.all([nativeClose, idle]).then(() => 'closed'), deadline]);
      if (timeout) clearTimeout(timeout);

      if (outcome === 'timeout') {
        const error = new ServiceUnavailableError('HTTP/2 shutdown deadline exceeded', {
          code: 'HTTP2_SHUTDOWN_TIMEOUT',
          details: { timeoutMs, activeStreams: state.streams.size, activeSessions: state.sessions.size, forced: !!force },
        });
        if (!force) throw error;
        for (const stream of state.streams) stream.close(http2.constants.NGHTTP2_CANCEL);
        for (const session of state.sessions) session.destroy(error);
      }

      await nativeClose;
      state.closed = true;
      app._onServerClosed?.(server);
      return server.diagnostics();
    })();
    server._rawnodeClosePromise = state.closePromise;
    return state.closePromise;
  };
  server.closeGracefully = server.gracefulClose;
  server.drain = server.gracefulClose;
  server.waitForIdle = (timeoutMs = 0) => {
    const idle = waitForIdle(state).then(() => server);
    if (!(Number(timeoutMs) > 0)) return idle;
    return Promise.race([
      idle,
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new ServiceUnavailableError('Timed out waiting for HTTP/2 streams', {
          code: 'HTTP2_IDLE_WAIT_TIMEOUT', details: { timeoutMs: Number(timeoutMs) },
        })), Number(timeoutMs));
        timer.unref?.();
      }),
    ]);
  };
  server.whenListening = () => server.listening ? Promise.resolve(server) : once(server, 'listening').then(() => server);
  server.ready = () => Promise.all([server.whenListening(), app.ready?.()]).then(() => server);
  server.reloadTls = (tlsOptions) => {
    if (typeof server.setSecureContext !== 'function') throw new TypeError('TLS reload is available only on secure HTTP/2 servers.');
    server.setSecureContext(tlsOptions);
    return server;
  };
  server._rawnodeState = state;

  server.once('listening', () => app._onServerReady?.(server));
  server.once('close', () => {
    state.closed = true;
    app._onServerClosed?.(server);
  });
  app._servers?.add?.(server);
  return server;
}

async function handleStream(app, stream, pseudoHeaders, options) {
  const method = String(pseudoHeaders[':method'] || 'GET').toUpperCase();
  const authority = String(pseudoHeaders[':authority'] || pseudoHeaders.host || 'localhost');
  const scheme = String(pseudoHeaders[':scheme'] || (stream.session?.socket?.encrypted ? 'https' : 'http'));
  const path = String(pseudoHeaders[':path'] || '/');
  const headers = new Headers();
  for (const [name, value] of Object.entries(pseudoHeaders)) {
    if (name.startsWith(':') || value == null || HOP_BY_HOP.has(name.toLowerCase())) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, String(item));
    else headers.set(name, String(value));
  }
  if (!headers.has('host')) headers.set('host', authority);

  const controller = new AbortController();
  const abort = () => controller.abort(Object.assign(new Error('HTTP/2 stream aborted'), { code: 'HTTP2_STREAM_ABORTED' }));
  stream.once('aborted', abort);
  stream.once('error', abort);

  try {
    const body = NO_BODY_METHODS.has(method) ? null : await readStreamBody(stream, options.maxBodyBytes, pseudoHeaders['content-length']);
    const request = new Request(`${scheme}://${authority}${path}`, {
      method,
      headers,
      body: body?.length ? body : undefined,
      signal: controller.signal,
    });
    const response = await dispatchFetch(app, request, {
      maxBodyBytes: options.maxBodyBytes,
      maxResponseBytes: options.maxResponseBytes,
      transport: 'http2',
      remoteAddress: stream.session?.socket?.remoteAddress,
    });
    const responseHeaders = { ':status': response.status };
    for (const [name, value] of response.headers) {
      if (!HOP_BY_HOP.has(name.toLowerCase())) responseHeaders[name] = value;
    }
    stream.respond(responseHeaders);
    if (method === 'HEAD' || response.status === 204 || response.status === 205 || response.status === 304 || !response.body) {
      stream.end();
      return;
    }
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!stream.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength))) await once(stream, 'drain');
      }
    } finally { reader.releaseLock?.(); }
    stream.end();
  } finally {
    stream.off?.('aborted', abort);
    stream.off?.('error', abort);
  }
}

async function readStreamBody(stream, limit, declaredValue) {
  const declared = Number(declaredValue);
  if (Number.isFinite(declared) && declared > limit) {
    throw new PayloadTooLargeError(`HTTP/2 request body exceeds ${limit} bytes`, {
      code: 'HTTP2_BODY_LIMIT', details: { limitBytes: limit, declaredBytes: declared },
    });
  }
  const chunks = [];
  let total = 0;
  for await (const value of stream) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    total += chunk.length;
    if (total > limit) {
      throw new PayloadTooLargeError(`HTTP/2 request body exceeds ${limit} bytes`, {
        code: 'HTTP2_BODY_LIMIT', details: { limitBytes: limit, receivedBytes: total },
      });
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return Buffer.alloc(0);
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
}

function sanitizeServerOptions(options, tls) {
  const ignored = new Set([
    'https', 'tls', 'allowHTTP1', 'maxBodyBytes', 'maxResponseBytes', 'maxActiveStreams',
    'retryAfterSeconds', 'gracefulTimeoutMs', 'key', 'cert', 'ca',
  ]);
  const out = {};
  for (const [key, value] of Object.entries(options)) if (!ignored.has(key) && value !== undefined) out[key] = value;
  if (!tls) return out;
  for (const key of ['key', 'cert', 'ca']) delete out[key];
  return out;
}

function waitForIdle(state) {
  if (state.streams.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (state.streams.size !== 0) return;
      clearInterval(timer);
      resolve();
    }, 5);
    timer.unref?.();
  });
}

export default createHttp2Server;
