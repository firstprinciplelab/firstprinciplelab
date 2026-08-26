'use strict';

import { HeaderBag } from '../support/headers.js';
import { HttpStatusError } from '../errors/index.js';
import { parseBody } from '../codecs/BodyDecoder.js';

export class HttpResponse {
  constructor(input = {}) {
    this.status = Number(input.status) || 0;
    this.statusText = input.statusText || '';
    this.headers = input.headers instanceof HeaderBag ? input.headers : new HeaderBag(input.headers);
    this.trailers = input.trailers instanceof HeaderBag ? input.trailers : new HeaderBag(input.trailers);
    this.data = input.data;
    this.body = input.data;
    this.rawBody = input.rawBody == null ? null : Buffer.from(input.rawBody);
    this.url = input.url || input.request?.url?.href || '';
    this.request = input.request || null;
    this.requestId = input.requestId || input.request?.id || null;
    this.attempts = Number(input.attempts) || 1;
    this.redirects = Object.freeze((input.redirects || []).map((entry) => Object.freeze({ ...entry })));
    this.fromCache = input.fromCache === true;
    this.cacheState = input.cacheState || null;
    this.timings = Object.freeze({ ...(input.timings || {}) });
    this.bytesReceived = Number(input.bytesReceived) || 0;
    this.rawBytesReceived = Number(input.rawBytesReceived) || 0;
    this.httpVersion = input.httpVersion || null;
    this.responseType = input.responseType || null;
  }

  successful() { return this.status >= 200 && this.status < 300; }
  ok() { return this.successful(); }
  failed() { return !this.successful(); }
  clientError() { return this.status >= 400 && this.status < 500; }
  serverError() { return this.status >= 500; }
  redirected() { return this.status >= 300 && this.status < 400; }
  noContent() { return this.status === 204; }
  unauthorized() { return this.status === 401; }
  forbidden() { return this.status === 403; }
  notFound() { return this.status === 404; }
  tooManyRequests() { return this.status === 429; }
  header(name, fallback = undefined) { return this.headers.get(name, fallback); }
  json() { return this.data; }
  text() { return typeof this.data === 'string' ? this.data : this.rawBody?.toString('utf8') ?? String(this.data ?? ''); }
  buffer() { return this.rawBody ? Buffer.from(this.rawBody) : Buffer.isBuffer(this.data) ? Buffer.from(this.data) : Buffer.from(this.text()); }
  stream() { return this.data && typeof this.data.pipe === 'function' ? this.data : null; }

  throw(options = {}) {
    const validate = typeof options.validateStatus === 'function' ? options.validateStatus : (status) => status >= 200 && status < 300;
    if (!validate(this.status)) throw new HttpStatusError(this, options);
    return this;
  }
  throwIf(condition, options = {}) { if (typeof condition === 'function' ? condition(this) : condition) throw new HttpStatusError(this, options); return this; }
  throwUnless(condition, options = {}) { return this.throwIf(!(typeof condition === 'function' ? condition(this) : condition), options); }

  clone(overrides = {}) {
    if (this.stream()) throw new TypeError('Streaming HTTP responses cannot be cloned.');
    return new HttpResponse({ ...this, rawBody: this.rawBody, headers: this.headers.clone(), trailers: this.trailers.clone(), ...overrides });
  }

  toJSON() {
    return {
      status: this.status,
      statusText: this.statusText,
      headers: this.headers.toObject({ preserveArrays: true }),
      data: Buffer.isBuffer(this.data) ? `<Buffer ${this.data.length} bytes>` : this.data,
      url: this.url,
      requestId: this.requestId,
      attempts: this.attempts,
      redirects: this.redirects,
      fromCache: this.fromCache,
      cacheState: this.cacheState,
      timings: this.timings,
      bytesReceived: this.bytesReceived,
      rawBytesReceived: this.rawBytesReceived,
      httpVersion: this.httpVersion,
      responseType: this.responseType,
    };
  }

  static async fromCache(entry, request, options = {}) {
    const headers = new HeaderBag(entry.headers);
    const responseType = resolveCachedResponseType(request.responseType, headers.get('content-type'), entry.status, request.method);
    const data = await parseBody(Buffer.from(entry.body), responseType, headers, options);
    return new HttpResponse({
      status: entry.status,
      statusText: entry.statusText,
      headers,
      data,
      rawBody: entry.body,
      url: entry.url || request.url.href,
      request,
      requestId: request.id,
      attempts: options.attempts || 0,
      redirects: options.redirects || [],
      fromCache: true,
      cacheState: options.cacheState || 'fresh',
      timings: { cache: true, total: 0 },
      bytesReceived: entry.body.length,
      rawBytesReceived: entry.body.length,
      responseType,
    });
  }
}

function resolveCachedResponseType(requested, contentType, status, method) {
  const type = String(requested || 'auto').toLowerCase();
  if (type !== 'auto') return type;
  if (String(method).toUpperCase() === 'HEAD' || [204, 205, 304].includes(Number(status))) return 'buffer';
  const mime = String(contentType || '').split(';', 1)[0].trim().toLowerCase();
  if (mime === 'application/json' || mime.endsWith('+json')) return 'json';
  if (mime.startsWith('text/')) return 'text';
  return 'buffer';
}
