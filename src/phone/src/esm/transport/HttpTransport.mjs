
'use strict';

import http from 'node:http';
import https from 'node:https';
import { ProviderError } from '../errors/PhoneError.mjs';
import { bytes, throwIfAborted, withDeadline } from '../support/utilities.mjs';

function retryAfterMs(headers = {}) {
  const value = headers['retry-after'];
  if (value == null) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

export class HttpResponse {
  constructor(input) {
    this.statusCode = input.statusCode;
    this.statusMessage = input.statusMessage || '';
    this.headers = input.headers || {};
    this.body = input.body || Buffer.alloc(0);
    this.durationMs = input.durationMs || 0;
    this.request = input.request || null;
    this._text = null;
    this._json = undefined;
  }
  text() { if (this._text == null) this._text = this.body.toString('utf8'); return this._text; }
  json(fallback = undefined) {
    if (this._json !== undefined) return this._json;
    const text = this.text().trim();
    if (!text) return (this._json = fallback);
    try { return (this._json = JSON.parse(text)); }
    catch { return fallback; }
  }
  get ok() { return this.statusCode >= 200 && this.statusCode < 300; }
  get retryAfterMs() { return retryAfterMs(this.headers); }
}

export class HttpTransport {
  constructor(options = {}) {
    this.options = {
      keepAlive: options.keepAlive !== false,
      maxSockets: Math.max(1, Number(options.maxSockets || 100)),
      maxFreeSockets: Math.max(0, Number(options.maxFreeSockets || 20)),
      timeoutMs: Math.max(1, Number(options.timeoutMs || 15_000)),
      maxResponseBytes: Math.max(1024, Number(options.maxResponseBytes || 2 * 1024 * 1024)),
      rejectUnauthorized: options.rejectUnauthorized !== false,
    };
    this.httpAgent = options.httpAgent || new http.Agent({ keepAlive: this.options.keepAlive, maxSockets: this.options.maxSockets, maxFreeSockets: this.options.maxFreeSockets });
    this.httpsAgent = options.httpsAgent || new https.Agent({ keepAlive: this.options.keepAlive, maxSockets: this.options.maxSockets, maxFreeSockets: this.options.maxFreeSockets, rejectUnauthorized: this.options.rejectUnauthorized });
    this.closed = false;
  }

  async request(input, options = {}) {
    if (this.closed) throw new ProviderError('HTTP transport is closed', { code: 'PHONE_TRANSPORT_CLOSED', retryable: false });
    const spec = typeof input === 'string' || input instanceof URL ? { url: input } : { ...(input || {}) };
    const target = spec.url ? new URL(spec.url) : null;
    const protocol = spec.protocol || target?.protocol || 'https:';
    const client = protocol === 'http:' ? http : https;
    const body = spec.body == null ? null : (Buffer.isBuffer(spec.body) ? spec.body : Buffer.from(String(spec.body)));
    const headers = { ...(spec.headers || {}) };
    if (body && headers['Content-Length'] == null && headers['content-length'] == null) headers['Content-Length'] = body.length;
    const deadline = withDeadline(options.signal || spec.signal, Number(options.timeoutMs || spec.timeoutMs || this.options.timeoutMs), 'Phone provider request deadline exceeded');
    throwIfAborted(deadline.signal);
    const requestOptions = {
      protocol,
      hostname: spec.hostname || target?.hostname,
      port: spec.port || target?.port || undefined,
      path: spec.path || (target ? `${target.pathname}${target.search}` : '/'),
      method: spec.method || 'GET',
      headers,
      auth: spec.auth,
      agent: spec.agent || (protocol === 'http:' ? this.httpAgent : this.httpsAgent),
      signal: deadline.signal,
      rejectUnauthorized: spec.rejectUnauthorized ?? this.options.rejectUnauthorized,
      servername: spec.servername,
      ca: spec.ca,
      cert: spec.cert,
      key: spec.key,
    };
    const maxResponseBytes = Number(spec.maxResponseBytes || options.maxResponseBytes || this.options.maxResponseBytes);
    const started = process.hrtime.bigint();
    let requestFinished = false;
    let requestCreated = false;
    try {
      return await new Promise((resolve, reject) => {
        const req = client.request(requestOptions, (res) => {
          const chunks = [];
          let total = 0;
          res.on('data', (chunk) => {
            total += chunk.length;
            if (total > maxResponseBytes) {
              const error = new ProviderError(`Provider response exceeded ${maxResponseBytes} bytes`, { code: 'PHONE_RESPONSE_TOO_LARGE', retryable: false, status: 502 });
              reject(error);
              res.destroy();
              return;
            }
            chunks.push(chunk);
          });
          res.once('aborted', () => reject(new ProviderError('Provider response was aborted', { code: 'PHONE_RESPONSE_ABORTED', retryable: true, ambiguous: requestFinished })));
          res.once('error', (error) => reject(this._transportError(error, { requestFinished })));
          res.once('end', () => {
            const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
            resolve(new HttpResponse({ statusCode: res.statusCode || 0, statusMessage: res.statusMessage, headers: res.headers, body: Buffer.concat(chunks, total), durationMs, request: { method: requestOptions.method, hostname: requestOptions.hostname, path: requestOptions.path, bytes: bytes(body) } }));
          });
        });
        requestCreated = true;
        req.once('finish', () => { requestFinished = true; });
        req.once('error', (error) => reject(this._transportError(error, { requestFinished, requestCreated })));
        if (body) req.end(body); else req.end();
      });
    } finally {
      deadline.dispose();
    }
  }

  _transportError(error, state = {}) {
    if (error instanceof ProviderError) return error;
    const aborted = error?.name === 'AbortError' || error?.code === 'ABORT_ERR' || error?.code === 'PHONE_DEADLINE_EXCEEDED';
    const ambiguous = state.requestFinished === true;
    return new ProviderError(aborted ? 'Provider request was aborted or timed out' : `Provider transport failure: ${error?.message || error}`, {
      code: aborted ? 'PHONE_PROVIDER_TIMEOUT' : 'PHONE_PROVIDER_NETWORK_ERROR',
      cause: error,
      retryable: true,
      ambiguous,
      status: aborted ? 504 : 502,
      details: { networkCode: error?.code || null },
    });
  }

  close() {
    this.closed = true;
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }
}

export { retryAfterMs };
export default HttpTransport;
