"use strict";

const http = require('node:http');
const https = require('node:https');
const { performance } = require('node:perf_hooks');
const { TransportError, DeliveryTimeoutError, AmbiguousDeliveryError } = require('../errors/index.cjs');
const { throwIfAborted } = require('../support/utilities.cjs');

class HttpTransport {
  constructor(options = {}) {
    this.options = {
      timeoutMs: 15_000,
      connectTimeoutMs: 5_000,
      maxResponseBytes: 1024 * 1024,
      maxSockets: 256,
      maxFreeSockets: 32,
      keepAlive: true,
      rejectUnauthorized: true,
      ...options,
    };
    this.httpAgent = options.httpAgent || new http.Agent({ keepAlive: this.options.keepAlive, maxSockets: this.options.maxSockets, maxFreeSockets: this.options.maxFreeSockets });
    this.httpsAgent = options.httpsAgent || new https.Agent({ keepAlive: this.options.keepAlive, maxSockets: this.options.maxSockets, maxFreeSockets: this.options.maxFreeSockets, rejectUnauthorized: this.options.rejectUnauthorized });
    this.closed = false;
  }

  request(input = {}) {
    if (this.closed) return Promise.reject(new TransportError('HTTP transport is closed.', { code: 'PHONE_TRANSPORT_CLOSED' }));
    const target = input.url ? new URL(input.url) : this._buildUrl(input);
    const client = target.protocol === 'http:' ? http : https;
    const body = normalizeBody(input.body);
    const headers = { ...(input.headers || {}) };
    if (body && headers['Content-Length'] == null && headers['content-length'] == null) headers['Content-Length'] = body.length;
    const timeoutMs = Number(input.timeoutMs || this.options.timeoutMs);
    const connectTimeoutMs = Number(input.connectTimeoutMs || this.options.connectTimeoutMs);
    const maxResponseBytes = Number(input.maxResponseBytes || this.options.maxResponseBytes);
    const started = performance.now();
    let requestFinished = false;
    let settled = false;

    return new Promise((resolve, reject) => {
      throwIfAborted(input.signal);
      const req = client.request(target, {
        method: input.method || 'GET',
        headers,
        auth: input.auth,
        agent: input.agent || (target.protocol === 'http:' ? this.httpAgent : this.httpsAgent),
        rejectUnauthorized: input.rejectUnauthorized ?? this.options.rejectUnauthorized,
        servername: input.servername,
      });

      const fail = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(normalizeTransportError(error, { requestFinished, target, method: input.method || 'GET' }));
      };

      const onAbort = () => req.destroy(input.signal.reason instanceof Error ? input.signal.reason : Object.assign(new Error('Operation aborted.'), { code: 'ABORT_ERR' }));
      const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0
        ? setTimeout(() => req.destroy(new DeliveryTimeoutError(`Phone provider request exceeded ${timeoutMs}ms.`)), timeoutMs)
        : null;
      timeout?.unref?.();

      const cleanup = () => {
        if (timeout) clearTimeout(timeout);
        input.signal?.removeEventListener?.('abort', onAbort);
      };
      input.signal?.addEventListener?.('abort', onAbort, { once: true });

      req.once('socket', (socket) => {
        if (!socket.connecting) return;
        const connectTimer = Number.isFinite(connectTimeoutMs) && connectTimeoutMs > 0
          ? setTimeout(() => req.destroy(new DeliveryTimeoutError(`Phone provider connection exceeded ${connectTimeoutMs}ms.`)), connectTimeoutMs)
          : null;
        connectTimer?.unref?.();
        socket.once(target.protocol === 'https:' ? 'secureConnect' : 'connect', () => connectTimer && clearTimeout(connectTimer));
      });
      req.once('finish', () => { requestFinished = true; });
      req.once('error', fail);

      req.once('response', (res) => {
        const chunks = [];
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > maxResponseBytes) {
            res.destroy(new TransportError(`Provider response exceeded ${maxResponseBytes} bytes.`, { code: 'PHONE_RESPONSE_TOO_LARGE' }));
            return;
          }
          chunks.push(chunk);
        });
        res.once('error', fail);
        res.once('end', () => {
          if (settled) return;
          settled = true;
          cleanup();
          const buffer = Buffer.concat(chunks, bytes);
          const text = buffer.toString(input.responseEncoding || 'utf8');
          let json = null;
          if (text) {
            try { json = JSON.parse(text); } catch {}
          }
          resolve({
            statusCode: Number(res.statusCode || 0),
            headers: res.headers,
            body: buffer,
            text,
            json,
            durationMs: performance.now() - started,
            requestId: res.headers['x-request-id'] || res.headers['request-id'] || res.headers['x-correlation-id'] || null,
            url: target.toString(),
          });
        });
      });

      if (body) req.write(body);
      req.end();
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }

  _buildUrl(input) {
    const protocol = input.protocol || 'https:';
    const host = input.hostname || input.host;
    if (!host) throw new TransportError('HTTP transport requires url or hostname.', { code: 'PHONE_TRANSPORT_TARGET_REQUIRED' });
    const port = input.port ? `:${input.port}` : '';
    return new URL(`${protocol}//${host}${port}${input.path || '/'}`);
  }
}

function normalizeBody(value) {
  if (value == null) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return Buffer.from(String(value));
}

function normalizeTransportError(error, context) {
  if (error instanceof TransportError || error instanceof DeliveryTimeoutError || error instanceof AmbiguousDeliveryError) return error;
  const aborted = error?.code === 'ABORT_ERR' || error?.name === 'AbortError';
  const timeout = error?.code === 'ETIMEDOUT' || /timeout/i.test(error?.message || '');
  if (timeout) return new DeliveryTimeoutError(error.message, { cause: error, ambiguous: context.requestFinished });
  if (context.requestFinished && !aborted) {
    return new AmbiguousDeliveryError(error?.message || 'Connection failed after request transmission.', {
      cause: error,
      details: { url: context.target.toString(), method: context.method },
    });
  }
  return new TransportError(error?.message || 'Provider transport failed.', {
    cause: error,
    code: aborted ? 'PHONE_REQUEST_ABORTED' : 'PHONE_TRANSPORT_ERROR',
    retryable: !aborted,
    ambiguous: false,
  });
}

module.exports = { HttpTransport };
