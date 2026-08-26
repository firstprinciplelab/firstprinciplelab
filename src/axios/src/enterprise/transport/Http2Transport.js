'use strict';

import http2 from 'node:http2';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { HeaderBag } from '../support/headers.js';
import { DeliveryState } from '../operation/DeliveryState.js';
import { HttpAbortError, HttpNetworkError, HttpTimeoutError, normalizeHttpError } from '../errors/index.js';

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'host']);

export class Http2Transport {
  constructor(options = {}) {
    this.options = options;
    this.sessions = new Map();
    this.closed = false;
    this.stats = { sessions: 0, requests: 0, responses: 0, errors: 0, goaway: 0 };
  }

  async request(request, context = {}) {
    if (this.closed) throw new HttpNetworkError('HTTP/2 transport is closed.', { code: 'HTTP_TRANSPORT_CLOSED' });
    const session = await this._session(request.url.origin, context.lookup, request);
    const headers = request.headers instanceof HeaderBag ? request.headers : new HeaderBag(request.headers);
    const h2Headers = { ':method': request.method, ':path': `${request.url.pathname || '/'}${request.url.search || ''}`, ':scheme': request.url.protocol.slice(0, -1), ':authority': request.url.host };
    for (const [name, value] of headers) if (!HOP_BY_HOP.has(name.toLowerCase())) h2Headers[name.toLowerCase()] = value;
    if (request.decompress !== false && !headers.has('accept-encoding')) h2Headers['accept-encoding'] = 'gzip, deflate, br';
    const timings = { startedAt: Date.now(), start: performance.now(), headers: null, upload: null };
    this.stats.requests++;
    context.delivery = DeliveryState.CONNECTING;

    return await new Promise((resolve, reject) => {
      let settled = false;
      let headersTimer = null;
      const stream = session.request(h2Headers, { endStream: request.body.source == null });
      const cleanup = () => { if (headersTimer) clearTimeout(headersTimer); headersTimer = null; request.signal?.removeEventListener?.('abort', onAbort); };
      const finish = (handler, value) => { if (settled) return; settled = true; cleanup(); handler(value); };
      const fail = (error, phase = 'request') => { this.stats.errors++; finish(reject, normalizeHttpError(error, { request, requestId: request.id, delivery: context.delivery, phase })); };
      const onAbort = () => stream.close(http2.constants.NGHTTP2_CANCEL, () => fail(request.signal.reason instanceof Error ? request.signal.reason : new HttpAbortError(), 'request'));
      request.signal?.addEventListener?.('abort', onAbort, { once: true });
      stream.once('error', (error) => fail(error));
      stream.once('aborted', () => fail(new HttpNetworkError('HTTP/2 stream aborted.', { code: 'HTTP2_STREAM_ABORTED', retryable: true })));
      stream.once('response', (responseHeaders) => {
        context.delivery = DeliveryState.RESPONSE_HEADERS;
        timings.headers = performance.now() - timings.start;
        const status = Number(responseHeaders[':status'] || 0);
        const cleanHeaders = {};
        for (const [name, value] of Object.entries(responseHeaders)) if (!name.startsWith(':')) cleanHeaders[name] = value;
        if (headersTimer) { clearTimeout(headersTimer); headersTimer = null; }
        const idle = request.timeout.bodyIdleMs;
        if (idle > 0) stream.setTimeout(idle, () => stream.destroy(new HttpTimeoutError(`HTTP/2 body idle timeout after ${idle}ms.`, { code: 'HTTP_BODY_IDLE_TIMEOUT', phase: 'body' })));
        this.stats.responses++;
        finish(resolve, { status, statusText: '', headers: new HeaderBag(cleanHeaders), rawHeaders: [], trailers: new HeaderBag(), stream, url: request.url.href, httpVersion: '2.0', timings, request: stream });
      });
      const timeout = request.timeout.headersMs;
      if (timeout > 0) {
        headersTimer = setTimeout(() => stream.destroy(new HttpTimeoutError(`HTTP/2 headers timeout after ${timeout}ms.`, { code: 'HTTP_HEADERS_TIMEOUT', phase: 'headers' })), timeout);
        headersTimer.unref?.();
      }
      if (request.body.source != null) void writeBody(stream, request, context, timings).catch((error) => { stream.destroy(error); fail(error, 'upload'); });
    });
  }

  async _session(origin, lookup, request) {
    const existing = this.sessions.get(origin);
    if (existing && !existing.closed && !existing.destroyed) return existing;
    const session = http2.connect(origin, { lookup, ...(request.transportOptions?.http2 || {}) });
    this.sessions.set(origin, session);
    this.stats.sessions++;
    session.on('goaway', () => { this.stats.goaway++; this.sessions.delete(origin); });
    session.on('error', () => { this.stats.errors++; this.sessions.delete(origin); });
    session.on('close', () => this.sessions.delete(origin));
    const timeout = request.timeout.connectMs;
    let timer = null;
    try {
      await Promise.race([
        once(session, 'connect'),
        timeout > 0 ? new Promise((_, reject) => { timer = setTimeout(() => { session.destroy(); reject(new HttpTimeoutError(`HTTP/2 connect timeout after ${timeout}ms.`, { code: 'HTTP_CONNECT_TIMEOUT', phase: 'connect' })); }, timeout); timer.unref?.(); }) : new Promise(() => {}),
      ]);
    } finally { if (timer) clearTimeout(timer); }
    return session;
  }

  diagnostics() { return { closed: this.closed, sessions: this.sessions.size, stats: { ...this.stats } }; }
  async close() { if (this.closed) return; this.closed = true; await Promise.allSettled(Array.from(this.sessions.values(), (session) => new Promise((resolve) => { session.close(resolve); setTimeout(() => { session.destroy(); resolve(); }, 1_000).unref?.(); }))); this.sessions.clear(); }
  destroy() { for (const session of this.sessions.values()) session.destroy(); this.sessions.clear(); this.closed = true; }
}

async function writeBody(stream, request, context, timings) {
  const source = await request.body.create();
  context.delivery = DeliveryState.HEADERS_WRITTEN;
  if (Buffer.isBuffer(source) || source instanceof Uint8Array || typeof source === 'string') { context.delivery = DeliveryState.BODY_WRITTEN; stream.end(source); timings.upload = performance.now() - timings.start; return; }
  let loaded = 0;
  for await (const chunk of source) {
    if (request.signal?.aborted) throw request.signal.reason instanceof Error ? request.signal.reason : new HttpAbortError();
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    loaded += bytes.length;
    context.delivery = DeliveryState.BODY_PARTIALLY_WRITTEN;
    if (!stream.write(bytes)) await once(stream, 'drain', { signal: request.signal });
    request.onUploadProgress?.({ loaded, total: request.body.length });
  }
  context.delivery = DeliveryState.BODY_WRITTEN;
  stream.end();
  timings.upload = performance.now() - timings.start;
}
