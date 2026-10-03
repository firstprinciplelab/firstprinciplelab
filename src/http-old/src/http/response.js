'use strict';

import http from 'node:http';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import mime from '../mime/index.js';
import { FileResponder, contentDisposition } from '../files/FileResponder.js';
import { stringifyJsonAsync } from './JsonStringifyPool.js';
import { bufferEtag } from '../support/etag.js';

const DEFAULT_FILE_RESPONDER = new FileResponder();

function isObject(value) { return value !== null && typeof value === 'object'; }
function noBodyStatus(status) { return (status >= 100 && status < 200) || status === 204 || status === 205 || status === 304; }

export function appendVary(current, field) {
  const value = String(field || '').trim();
  if (!value) return current;
  if (current == null) return value;
  const existing = Array.isArray(current) ? current.join(', ') : String(current);
  if (existing.trim() === '*') return '*';
  const tokens = existing.split(',').map((item) => item.trim()).filter(Boolean);
  if (tokens.some((item) => item.toLowerCase() === value.toLowerCase())) return existing;
  return [...tokens, value].join(', ');
}

function resolveFormatType(key) {
  const value = String(key || '').trim();
  if (!value) return null;
  if (value === 'text') return 'text/plain';
  if (value.includes('/')) {
    try { return mime.normalize(value); } catch { return null; }
  }
  return mime.fromExtension(value);
}

export class RawResponse extends http.ServerResponse {
  status(code) {
    const status = Number(code);
    if (!Number.isInteger(status) || status < 100 || status > 999) throw new RangeError(`Invalid HTTP status code: ${code}`);
    this.statusCode = status;
    return this;
  }

  set(field, value) {
    if (isObject(field) && !Array.isArray(field)) {
      for (const [name, item] of Object.entries(field)) this.setHeader(name, item);
      return this;
    }
    this.setHeader(field, value);
    return this;
  }

  get(field) { return this.getHeader(field); }

  append(field, value) {
    const current = this.getHeader(field);
    if (current == null) this.setHeader(field, value);
    else if (Array.isArray(current)) this.setHeader(field, [...current, ...(Array.isArray(value) ? value : [value])]);
    else this.setHeader(field, [current, ...(Array.isArray(value) ? value : [value])]);
    return this;
  }

  remove(field) { this.removeHeader(field); return this; }

  type(extOrType) {
    const headers = mime.headers.for(extOrType);
    for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
    return this;
  }

  vary(field) { this.setHeader('Vary', appendVary(this.getHeader('Vary'), field)); return this; }

  format(map) {
    const object = map || Object.create(null);
    const fallback = object.default;
    const offered = [];
    const handlers = new Map();
    for (const key of Object.keys(object)) {
      if (key === 'default' || typeof object[key] !== 'function') continue;
      const type = resolveFormatType(key);
      if (!type || handlers.has(type)) continue;
      handlers.set(type, object[key]);
      offered.push(type);
    }
    this.vary('Accept');
    const best = offered.length ? mime.best(offered, { acceptHeader: this.req?.headers?.accept }) : null;
    if (!best) {
      if (typeof fallback === 'function') fallback.call(this, this.req, this);
      else this.status(406).type('text/plain').send('Not Acceptable');
      return this;
    }
    this.type(best.type);
    handlers.get(best.type)?.call(this, this.req, this);
    return this;
  }

  send(body) {
    if (body == null) return this._endBody(null);
    if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body.buffer, body.byteOffset, body.byteLength);
      if (!this.getHeader('Content-Type')) this.type('application/octet-stream');
      return this._endBody(buffer);
    }
    if (typeof body === 'string') {
      if (!this.getHeader('Content-Type')) this.type('text/plain');
      return this._endBody(body);
    }
    if (typeof body === 'number' || typeof body === 'boolean' || typeof body === 'bigint') {
      if (!this.getHeader('Content-Type')) this.type('text/plain');
      return this._endBody(String(body));
    }
    return this.json(body);
  }

  json(value) {
    if (value === undefined) return this._endBody(null);
    let output;
    try {
      output = stringifyJson(value, this.app?.settings?.json || {});
      if (this.app?.settings?.['json escape'] === true && typeof output === 'string') output = escapeJsonForHtml(output);
    }
    catch (error) {
      error.statusCode ||= 500;
      throw error;
    }
    if (!this.getHeader('Content-Type')) this.type('application/json');
    return this._endBody(output);
  }

  async jsonAsync(value, options = {}) {
    if (value === undefined) { this._endBody(null); return this; }
    const settings = { ...(this.app?.settings?.json || {}), ...options };
    let output = await stringifyJsonAsync(value, settings);
    if (this.app?.settings?.['json escape'] === true && typeof output === 'string') output = escapeJsonForHtml(output);
    if (!this.getHeader('Content-Type')) this.type('application/json');
    this._endBody(output);
    return this;
  }

  problem(statusOrProblem, maybeProblem = {}) {
    const problem = typeof statusOrProblem === 'number' ? maybeProblem : (statusOrProblem || {});
    const status = typeof statusOrProblem === 'number' ? statusOrProblem : (problem.status || this.statusCode || 500);
    this.status(status);
    this.type('application/problem+json');
    return this.json({
      type: problem.type || 'about:blank',
      title: problem.title || http.STATUS_CODES[status] || 'Error',
      status,
      detail: problem.detail || problem.message,
      instance: problem.instance || this.req?.originalUrl || this.req?.url,
      requestId: problem.requestId || this.req?.id || undefined,
      ...(problem.extensions || {}),
    });
  }

  sendStatus(code) {
    this.statusCode = Number(code) | 0;
    const message = http.STATUS_CODES[this.statusCode] || String(this.statusCode);
    if (!this.getHeader('Content-Type')) this.type('text/plain');
    return this._endBody(message);
  }

  location(url) { this.setHeader('Location', String(url)); return this; }

  redirect(statusOrUrl, maybeUrl) {
    let status = 302;
    let url = statusOrUrl;
    if (typeof statusOrUrl === 'number') { status = statusOrUrl; url = maybeUrl; }
    this.status(status).location(url);
    return this._endBody(null);
  }

  cookie(name, value, options = {}) {
    this.append('Set-Cookie', serializeCookie(name, value, options));
    return this;
  }

  clearCookie(name, options = {}) {
    return this.cookie(name, '', { ...options, expires: new Date(0), maxAge: 0 });
  }

  attachment(filename) {
    if (filename && !this.getHeader('Content-Type')) this.type(filename);
    this.setHeader('Content-Disposition', contentDisposition(filename || 'download'));
    return this;
  }

  async render(viewName, data = {}, options = {}) {
    const renderer = options.renderer || this.app?._renderer || this.app?.renderView || (() => {
      try { return this.app?.resolve?.('view'); } catch { return null; }
    })();
    if (!renderer) throw new Error('Response renderer is not configured.');
    const output = typeof renderer === 'function'
      ? await renderer(viewName, data, { req: this.req, res: this, ...options })
      : await renderer.render(viewName, data, { req: this.req, res: this, ...options });
    if (!this.getHeader('Content-Type')) this.type('text/html');
    this.send(output);
    return this;
  }

  ok(value = { ok: true }) { this.status(200); return this.send(value); }
  created(value = null, location = null) { this.status(201); if (location) this.location(location); return this.send(value); }
  accepted(value = null) { this.status(202); return this.send(value); }
  noContent() { this.status(204); return this._endBody(null); }

  sendFile(filePath, options = {}, callback = null) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const responder = options.responder || this.app?._fileResponder || DEFAULT_FILE_RESPONDER;
    const task = responder.send(this.req, this, filePath, options);
    task.then(
      () => callback?.(null),
      (error) => {
        if (callback) return callback(error);
        if (this.app?._onError) return this.app._onError(error, this.req, this);
        if (!this.headersSent) this.status(500).end();
        else this.destroy(error);
      },
    );
    this._sendFilePromise = task;
    return this;
  }

  async sendFileAsync(filePath, options = {}) {
    const responder = options.responder || this.app?._fileResponder || DEFAULT_FILE_RESPONDER;
    await responder.send(this.req, this, filePath, options);
    return this;
  }

  download(filePath, filename = null, options = {}, callback = null) {
    if (filename && typeof filename === 'object') { callback = options; options = filename; filename = null; }
    this.attachment(filename || filePath.split(/[\\/]/).pop());
    return this.sendFile(filePath, options, callback);
  }

  async sendStream(stream, options = {}) {
    if (options.type && !this.getHeader('Content-Type')) this.type(options.type);
    if (options.headers) this.set(options.headers);
    await this._beforeStreamSend();
    if (this.writableEnded) return this;
    const signal = options.signal || this.req?.signal;
    if (signal) await pipeline(stream, this, { signal });
    else await pipeline(stream, this);
    return this;
  }

  async ndjson(iterable, options = {}) {
    if (!this.getHeader('Content-Type')) this.type('application/x-ndjson');
    if (options.headers) this.set(options.headers);
    await this._beforeStreamSend();
    if (this.writableEnded) return this;
    for await (const value of iterable) {
      this.req?.throwIfAborted?.();
      const line = typeof value === 'string' ? value : stringifyJson(value, options);
      if (!this.write(line + '\n')) await once(this, 'drain');
    }
    this.end();
    return this;
  }

  sse(options = {}) {
    // SSE is streaming; hooks may still mutate headers synchronously. Async
    // onSend hooks should be registered before opening an SSE response.
    const sendHook = this.app?._hooks?.compile?.('onSend');
    if (sendHook && !this._rawnodeOnSendDone) {
      this._rawnodeOnSendDone = true;
      Promise.resolve(sendHook(this.req, this, null)).catch((error) => this.app?._onLateError?.(error, this.req, this));
    }
    if (!this.headersSent) {
      this.statusCode = options.status || 200;
      this.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      this.setHeader('Cache-Control', options.cacheControl || 'no-cache, no-transform');
      this.setHeader('Connection', 'keep-alive');
      this.setHeader('X-Accel-Buffering', 'no');
      this.flushHeaders?.();
    }
    return new SseWriter(this, options);
  }

  cache(value = {}) {
    if (typeof value === 'string') this.setHeader('Cache-Control', value);
    else {
      const parts = [value.private ? 'private' : 'public'];
      if (value.maxAge != null) parts.push(`max-age=${Math.max(0, Math.floor(Number(value.maxAge) / 1000))}`);
      if (value.sMaxAge != null) parts.push(`s-maxage=${Math.max(0, Math.floor(Number(value.sMaxAge) / 1000))}`);
      if (value.immutable) parts.push('immutable');
      if (value.noStore) parts.push('no-store');
      if (value.mustRevalidate) parts.push('must-revalidate');
      this.setHeader('Cache-Control', parts.join(', '));
    }
    return this;
  }

  noCache() {
    this.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    this.setHeader('Pragma', 'no-cache');
    this.setHeader('Expires', '0');
    return this;
  }

  etag(value) { this.setHeader('ETag', String(value)); return this; }
  lastModified(value) { this.setHeader('Last-Modified', new Date(value).toUTCString()); return this; }

  onFinish(callback) {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      callback(this.req, this);
    };
    this.once('finish', finish);
    this.once('close', finish);
    return this;
  }

  _endBody(body) {
    if (this.writableEnded || this.destroyed) return this;
    const hooks = !this._rawnodeOnSendDone && !this._rawnodeOnSendFailed
      ? this.app?._hooks
      : null;
    if (!hooks?.has?.('onSend')) return this._finalizeBody(body);

    this._rawnodeOnSendDone = true;
    Promise.resolve(hooks.runWaterfall('onSend', body, this.req, this)).then((finalBody) => {
      if (!this.writableEnded && !this.destroyed) this._finalizeBody(finalBody);
    }, (error) => {
      this._rawnodeOnSendFailed = true;
      if (this.app?._onError && !this.writableEnded) this.app._onError(error, this.req, this);
      else this.destroy(error);
    });
    return this;
  }

  async _beforeStreamSend() {
    if (this._rawnodeOnSendDone || this._rawnodeOnSendFailed) return;
    const hooks = this.app?._hooks;
    if (!hooks?.has?.('onSend')) return;
    this._rawnodeOnSendDone = true;
    try { await hooks.runWaterfall('onSend', null, this.req, this); }
    catch (error) {
      this._rawnodeOnSendFailed = true;
      throw error;
    }
  }

  _finalizeBody(body) {
    if (this.writableEnded || this.destroyed) return this;
    if (noBodyStatus(this.statusCode)) {
      this.removeHeader('Content-Type');
      this.removeHeader('Content-Length');
      this.removeHeader('Transfer-Encoding');
      this.end();
      return this;
    }
    const isHead = String(this.req?.method || '').toUpperCase() === 'HEAD';
    if (body == null) {
      if (!this.headersSent && !this.hasHeader('Content-Length')) this.setHeader('Content-Length', '0');
      this.end();
      return this;
    }

    const materialized = Buffer.isBuffer(body) || body instanceof Uint8Array
      ? body
      : String(body);
    const length = Buffer.isBuffer(materialized) || materialized instanceof Uint8Array
      ? materialized.byteLength
      : Buffer.byteLength(materialized);

    const etagEnabled = this.app?.settings?.etag === true;
    const maxEtagBytes = Math.max(0, Number(this.app?.settings?.['etag max bytes'] ?? 1024 * 1024));
    if (etagEnabled && length <= maxEtagBytes && !this.headersSent && !this.hasHeader('ETag') && this.statusCode >= 200 && this.statusCode < 300) {
      this.setHeader('ETag', bufferEtag(materialized, { weak: true }));
      if (this.req?.fresh) {
        this.statusCode = 304;
        this.removeHeader('Content-Type');
        this.removeHeader('Content-Length');
        this.removeHeader('Transfer-Encoding');
        this.end();
        return this;
      }
    }

    if (!this.headersSent && !this.hasHeader('Content-Length')) this.setHeader('Content-Length', String(length));
    this.end(isHead ? undefined : materialized);
    return this;
  }
}

export class SseWriter {
  constructor(response, options = {}) {
    this.res = response;
    this.closed = false;
    this.heartbeatMs = Math.max(0, Number(options.heartbeatMs || 0));
    this.timer = null;
    if (options.retry != null) this.res.write(`retry: ${Math.max(0, Number(options.retry))}\n\n`);
    if (this.heartbeatMs > 0) {
      this.timer = setInterval(() => { if (!this.closed) this.comment('heartbeat'); }, this.heartbeatMs);
      this.timer.unref?.();
    }
    const close = () => this._cleanup();
    response.once('close', close);
    response.once('finish', close);
  }

  async send(data, options = {}) {
    if (this.closed) return false;
    let payload = '';
    if (options.id != null) payload += `id: ${sanitizeSse(options.id)}\n`;
    if (options.event) payload += `event: ${sanitizeSse(options.event)}\n`;
    if (options.retry != null) payload += `retry: ${Math.max(0, Number(options.retry))}\n`;
    const value = typeof data === 'string' ? data : stringifyJson(data, options);
    for (const line of String(value).split(/\r?\n/)) payload += `data: ${line}\n`;
    payload += '\n';
    if (!this.res.write(payload)) await once(this.res, 'drain');
    return true;
  }

  async event(name, data, options = {}) { return this.send(data, { ...options, event: name }); }
  comment(value = '') { if (!this.closed) this.res.write(`: ${sanitizeSse(value)}\n\n`); return this; }
  close() { if (!this.closed) this.res.end(); this._cleanup(); }
  _cleanup() { this.closed = true; if (this.timer) clearInterval(this.timer); this.timer = null; }
}

function stringifyJson(value, options = {}) {
  const replacer = options.replacer || (options.bigint === 'string'
    ? (_key, item) => typeof item === 'bigint' ? item.toString() : item
    : undefined);
  return JSON.stringify(value, replacer, options.spaces || 0);
}

function escapeJsonForHtml(value) {
  return value.replace(/[<>&\u2028\u2029]/g, (character) => {
    if (character === '<') return '\\u003c';
    if (character === '>') return '\\u003e';
    if (character === '&') return '\\u0026';
    if (character === '\u2028') return '\\u2028';
    return '\\u2029';
  });
}

function serializeCookie(name, value, options) {
  const key = String(name);
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key)) throw new TypeError('Invalid cookie name.');
  const encoder = options.encode || encodeURIComponent;
  let output = `${key}=${encoder(String(value))}`;
  if (options.maxAge != null) output += `; Max-Age=${Math.max(0, Math.floor(Number(options.maxAge) / 1000))}`;
  if (options.domain) output += `; Domain=${options.domain}`;
  if (options.path) output += `; Path=${options.path}`;
  if (options.expires) output += `; Expires=${new Date(options.expires).toUTCString()}`;
  if (options.httpOnly) output += '; HttpOnly';
  if (options.secure) output += '; Secure';
  if (options.partitioned) output += '; Partitioned';
  if (options.priority) output += `; Priority=${capitalize(options.priority)}`;
  if (options.sameSite) output += `; SameSite=${options.sameSite === true ? 'Strict' : capitalize(options.sameSite)}`;
  return output;
}

function capitalize(value) {
  const string = String(value).toLowerCase();
  return string.charAt(0).toUpperCase() + string.slice(1);
}

function sanitizeSse(value) { return String(value).replace(/[\r\n]/g, ''); }
