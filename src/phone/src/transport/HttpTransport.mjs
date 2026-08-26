'use strict';

import http from 'node:http';
import https from 'node:https';
import { randomUUID } from 'node:crypto';
import { AgentPool } from './AgentPool.mjs';
import { HttpResponse } from './HttpResponse.mjs';
import { readResponseBody, parseResponseBody } from './ResponseBodyReader.mjs';
import { ProviderError, DeliveryTimeoutError } from '../errors/index.mjs';
import { byteLength } from '../support/utilities.mjs';

function normalizeRequest(options = {}) {
  let url = options.url ? new URL(options.url) : null;
  const protocol = options.protocol || url?.protocol || 'https:';
  const hostname = options.hostname || url?.hostname;
  const port = options.port || url?.port || undefined;
  const path = options.path || `${url?.pathname || '/'}${url?.search || ''}`;
  return { protocol, hostname, port, path };
}

function normalizeBody(body) {
  if (body == null) return null;
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  return Buffer.from(String(body));
}

export class HttpTransport {
  constructor(options = {}) {
    this.options = {
      connectTimeoutMs: Math.max(1, Number(options.connectTimeoutMs) || 10_000),
      responseTimeoutMs: Math.max(1, Number(options.responseTimeoutMs) || 30_000),
      totalTimeoutMs: Math.max(1, Number(options.totalTimeoutMs) || 45_000),
      maxRequestBytes: Math.max(1, Number(options.maxRequestBytes) || 2 * 1024 * 1024),
      maxResponseBytes: Math.max(1, Number(options.maxResponseBytes) || 2 * 1024 * 1024),
      userAgent: options.userAgent || 'RawNode-Phone/2.0',
    };
    this.agents = options.agentPool || new AgentPool(options.agent || options);
    this.metrics = { requests: 0, successes: 0, failures: 0, timeouts: 0, aborts: 0, ambiguous: 0, bytesSent: 0, bytesReceived: 0 };
  }

  request(options = {}) {
    const target = normalizeRequest(options);
    if (!target.hostname) return Promise.reject(new TypeError('HTTP transport requires a hostname or URL'));
    const body = normalizeBody(options.body);
    if (byteLength(body) > (options.maxRequestBytes || this.options.maxRequestBytes)) return Promise.reject(new ProviderError('Provider request exceeded the configured limit', { code: 'PHONE_PROVIDER_REQUEST_TOO_LARGE' }));
    const requestId = options.requestId || randomUUID();
    const startedAt = performance.now();
    const signal = options.signal;
    const headers = { 'user-agent': this.options.userAgent, ...Object.fromEntries(Object.entries(options.headers || {}).map(([key, value]) => [key.toLowerCase(), value])) };
    if (body && headers['content-length'] == null) headers['content-length'] = String(body.length);
    const requestOptions = {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: target.path,
      method: String(options.method || 'GET').toUpperCase(),
      headers,
      auth: options.auth,
      agent: options.agent || this.agents.get(target.protocol),
      rejectUnauthorized: options.rejectUnauthorized !== false,
      servername: options.servername,
    };
    const client = target.protocol === 'http:' ? http : https;
    const totalTimeoutMs = Math.max(1, Number(options.totalTimeoutMs) || this.options.totalTimeoutMs);
    const responseTimeoutMs = Math.max(1, Number(options.responseTimeoutMs) || this.options.responseTimeoutMs);
    const maxResponseBytes = Math.max(1, Number(options.maxResponseBytes) || this.options.maxResponseBytes);
    this.metrics.requests += 1;
    this.metrics.bytesSent += body?.length || 0;

    return new Promise((resolve, reject) => {
      let settled = false;
      let requestFinished = false;
      let responseStarted = false;
      let totalTimer = null;
      let responseTimer = null;

      const req = client.request(requestOptions, async (res) => {
        responseStarted = true;
        clearTimeout(responseTimer);
        responseTimer = setTimeout(() => fail(new DeliveryTimeoutError('Provider response deadline exceeded', { provider: options.provider, ambiguous: requestFinished })), responseTimeoutMs);
        responseTimer.unref?.();
        try {
          const rawBody = await readResponseBody(res, { maxBytes: maxResponseBytes });
          this.metrics.bytesReceived += rawBody.length;
          const parsed = parseResponseBody(rawBody, String(res.headers['content-type'] || ''), options.responseType || 'auto');
          succeed(new HttpResponse({
            statusCode: res.statusCode,
            statusMessage: res.statusMessage,
            headers: res.headers,
            body: parsed,
            rawBody,
            durationMs: performance.now() - startedAt,
            requestId,
          }));
        } catch (error) { fail(error); }
      });

      const abort = () => {
        this.metrics.aborts += 1;
        req.destroy(signal?.reason instanceof Error ? signal.reason : new Error('Operation aborted'));
      };
      const cleanup = () => {
        clearTimeout(totalTimer); clearTimeout(responseTimer);
        signal?.removeEventListener?.('abort', abort);
      };
      const succeed = (value) => {
        if (settled) return;
        settled = true; cleanup(); this.metrics.successes += 1; resolve(value);
      };
      const fail = (error) => {
        if (settled) return;
        settled = true; cleanup(); this.metrics.failures += 1;
        const ambiguous = requestFinished && !responseStarted;
        if (ambiguous) this.metrics.ambiguous += 1;
        if (error instanceof ProviderError || error instanceof DeliveryTimeoutError) {
          error.ambiguous ||= ambiguous;
          reject(error);
          return;
        }
        reject(new ProviderError(error?.message || 'Provider transport failed', {
          code: error?.code || 'PHONE_PROVIDER_TRANSPORT_ERROR',
          retryable: true,
          ambiguous,
          provider: options.provider,
          cause: error,
        }));
      };

      req.once('finish', () => { requestFinished = true; });
      req.once('error', fail);
      req.setTimeout(Math.max(1, Number(options.socketTimeoutMs) || responseTimeoutMs), () => req.destroy(new DeliveryTimeoutError('Provider socket timeout', { provider: options.provider, ambiguous: requestFinished })));
      totalTimer = setTimeout(() => {
        this.metrics.timeouts += 1;
        req.destroy(new DeliveryTimeoutError('Provider request deadline exceeded', { provider: options.provider, ambiguous: requestFinished }));
      }, totalTimeoutMs);
      totalTimer.unref?.();
      if (signal?.aborted) return abort();
      signal?.addEventListener?.('abort', abort, { once: true });
      if (body) req.write(body);
      req.end();
    });
  }

  snapshot() { return { ...this.metrics }; }
  close() { this.agents.close(); }
}

export default HttpTransport;
