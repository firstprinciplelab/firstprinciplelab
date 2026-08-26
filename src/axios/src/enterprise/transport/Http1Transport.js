'use strict';

import http from 'node:http';
import https from 'node:https';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { HeaderBag } from '../support/headers.js';
import { DeliveryState } from '../operation/DeliveryState.js';
import { HttpAbortError, HttpBodyLimitError, HttpNetworkError, HttpTimeoutError, normalizeHttpError } from '../errors/index.js';

export class Http1Transport {
  constructor(options = {}) {
    this.options = options;
    this.httpAgent = options.httpAgent || new http.Agent(agentOptions(options));
    this.httpsAgent = options.httpsAgent || new https.Agent({ ...agentOptions(options), ...(options.tls || {}) });
    this.ownsHttpAgent = !options.httpAgent;
    this.ownsHttpsAgent = !options.httpsAgent;
    this.closed = false;
    this.stats = { requests: 0, responses: 0, errors: 0, bytesSent: 0, reusedSockets: 0, createdSockets: 0 };
  }

  request(request, context = {}) {
    if (this.closed) return Promise.reject(new HttpNetworkError('HTTP/1 transport is closed.', { code: 'HTTP_TRANSPORT_CLOSED' }));
    const url = request.url;
    const module = url.protocol === 'https:' ? https : http;
    const headers = request.headers instanceof HeaderBag ? request.headers : new HeaderBag(request.headers);
    if (request.decompress !== false && !headers.has('accept-encoding')) headers.set('Accept-Encoding', 'gzip, deflate, br');
    const timings = { startedAt: Date.now(), start: performance.now(), socket: null, connect: null, secureConnect: null, upload: null, headers: null };
    const options = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || undefined,
      path: `${url.pathname || '/'}${url.search || ''}`,
      method: request.method,
      headers: headers.toObject({ preserveArrays: true }),
      agent: url.protocol === 'https:' ? (request.agent || this.httpsAgent) : (request.agent || this.httpAgent),
      lookup: context.lookup,
      signal: request.signal,
      servername: url.protocol === 'https:' ? url.hostname : undefined,
      ...request.transportOptions,
    };
    this.stats.requests++;

    return new Promise((resolve, reject) => {
      let settled = false;
      let headersTimer = null;
      let connectTimer = null;
      let uploadTask = null;
      const finish = (handler, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        handler(value);
      };
      const cleanup = () => {
        if (headersTimer) clearTimeout(headersTimer);
        if (connectTimer) clearTimeout(connectTimer);
        headersTimer = null;
        connectTimer = null;
      };
      const fail = (error, phase = null) => {
        this.stats.errors++;
        finish(reject, normalizeHttpError(error, { request, requestId: request.id, delivery: context.delivery, phase }));
      };

      let nodeRequest;
      try {
        nodeRequest = module.request(options, (response) => {
          timings.headers = performance.now() - timings.start;
          context.delivery = DeliveryState.RESPONSE_HEADERS;
          if (headersTimer) { clearTimeout(headersTimer); headersTimer = null; }
          const responseHeaders = new HeaderBag(response.headers);
          if (response.rawHeaders && response.rawHeaders.length / 2 > request.limits.maxHeaders) {
            response.destroy();
            return fail(new HttpBodyLimitError(`HTTP response exceeds ${request.limits.maxHeaders} headers.`, { code: 'HTTP_HEADER_COUNT_EXCEEDED' }), 'headers');
          }
          if (responseHeaders.byteLength() > request.limits.maxHeaderBytes) {
            response.destroy();
            return fail(new HttpBodyLimitError(`HTTP response headers exceed ${request.limits.maxHeaderBytes} bytes.`, { code: 'HTTP_HEADERS_TOO_LARGE' }), 'headers');
          }
          const idle = request.timeout.bodyIdleMs;
          if (idle > 0) response.setTimeout(idle, () => response.destroy(new HttpTimeoutError(`HTTP body idle timeout after ${idle}ms.`, { code: 'HTTP_BODY_IDLE_TIMEOUT', phase: 'body' })));
          response.once('aborted', () => response.destroy(new HttpNetworkError('HTTP response aborted before completion.', { code: 'HTTP_RESPONSE_ABORTED', retryable: true })));
          response.once('error', (error) => { if (!settled) fail(error, 'body'); });
          this.stats.responses++;
          finish(resolve, {
            status: response.statusCode || 0,
            statusText: response.statusMessage || '',
            headers: responseHeaders,
            rawHeaders: response.rawHeaders || [],
            trailers: new HeaderBag(response.trailers || {}),
            stream: response,
            url: url.href,
            httpVersion: response.httpVersion,
            timings,
            request: nodeRequest,
          });
        });
      } catch (error) { fail(error, 'create'); return; }

      context.delivery = DeliveryState.CONNECTING;
      nodeRequest.once('socket', (socket) => {
        timings.socket = performance.now() - timings.start;
        if (nodeRequest.reusedSocket) this.stats.reusedSockets++; else this.stats.createdSockets++;
        if (!socket.connecting) { timings.connect = 0; return; }
        const connectTimeout = request.timeout.connectMs;
        if (connectTimeout > 0) {
          connectTimer = setTimeout(() => nodeRequest.destroy(new HttpTimeoutError(`HTTP connect timeout after ${connectTimeout}ms.`, { code: 'HTTP_CONNECT_TIMEOUT', phase: 'connect' })), connectTimeout);
          connectTimer.unref?.();
        }
        socket.once('connect', () => {
          timings.connect = performance.now() - timings.start;
          if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
        });
        socket.once('secureConnect', () => { timings.secureConnect = performance.now() - timings.start; });
      });
      nodeRequest.once('error', (error) => fail(error, error?.phase || 'request'));
      nodeRequest.once('abort', () => fail(new HttpAbortError(), 'request'));

      const headersTimeout = request.timeout.headersMs;
      if (headersTimeout > 0) {
        headersTimer = setTimeout(() => nodeRequest.destroy(new HttpTimeoutError(`HTTP response headers timeout after ${headersTimeout}ms.`, { code: 'HTTP_HEADERS_TIMEOUT', phase: 'headers' })), headersTimeout);
        headersTimer.unref?.();
      }

      uploadTask = writeBody(nodeRequest, request, context, this.stats, timings).catch((error) => {
        nodeRequest.destroy(error);
        fail(error, 'upload');
      });
      void uploadTask;
    });
  }

  diagnostics() {
    return {
      closed: this.closed,
      stats: { ...this.stats },
      httpAgent: agentSnapshot(this.httpAgent),
      httpsAgent: agentSnapshot(this.httpsAgent),
    };
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.ownsHttpAgent) this.httpAgent.destroy();
    if (this.ownsHttpsAgent) this.httpsAgent.destroy();
  }
  destroy() { this.close(); }
}

async function writeBody(nodeRequest, request, context, stats, timings) {
  const source = await request.body.create();
  context.delivery = DeliveryState.HEADERS_WRITTEN;
  if (source == null) { nodeRequest.end(); timings.upload = performance.now() - timings.start; return; }
  if (Buffer.isBuffer(source) || source instanceof Uint8Array || typeof source === 'string') {
    const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source);
    stats.bytesSent += bytes.length;
    context.delivery = DeliveryState.BODY_WRITTEN;
    request.onUploadProgress?.({ loaded: bytes.length, total: request.body.length });
    nodeRequest.end(bytes);
    timings.upload = performance.now() - timings.start;
    return;
  }
  let loaded = 0;
  try {
    for await (const chunk of source) {
      if (request.signal?.aborted) throw request.signal.reason instanceof Error ? request.signal.reason : new HttpAbortError();
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      loaded += bytes.length;
      if (loaded > request.limits.maxRequestBytes) throw new HttpBodyLimitError(`Request body exceeds ${request.limits.maxRequestBytes} bytes.`, { code: 'HTTP_REQUEST_BODY_TOO_LARGE' });
      stats.bytesSent += bytes.length;
      context.delivery = DeliveryState.BODY_PARTIALLY_WRITTEN;
      if (!nodeRequest.write(bytes)) await once(nodeRequest, 'drain', { signal: request.signal });
      request.onUploadProgress?.({ loaded, total: request.body.length });
    }
    context.delivery = DeliveryState.BODY_WRITTEN;
    nodeRequest.end();
    timings.upload = performance.now() - timings.start;
  } catch (error) {
    try { source.destroy?.(error); } catch {}
    throw error;
  }
}

function agentOptions(options) {
  return {
    keepAlive: options.keepAlive !== false,
    keepAliveMsecs: Math.max(1, Number(options.keepAliveMsecs) || 1_000),
    maxSockets: Math.max(1, Number(options.maxSockets) || 256),
    maxFreeSockets: Math.max(1, Number(options.maxFreeSockets) || 64),
    maxTotalSockets: Math.max(1, Number(options.maxTotalSockets) || 1_024),
    scheduling: options.scheduling === 'fifo' ? 'fifo' : 'lifo',
    timeout: Math.max(0, Number(options.socketTimeoutMs) || 0),
  };
}
function agentSnapshot(agent) {
  const count = (object) => Object.values(object || {}).reduce((sum, value) => sum + (Array.isArray(value) ? value.length : 0), 0);
  return { sockets: count(agent.sockets), freeSockets: count(agent.freeSockets), requests: count(agent.requests), maxSockets: agent.maxSockets, maxFreeSockets: agent.maxFreeSockets };
}
