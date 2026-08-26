'use strict';

import { Readable } from 'node:stream';
import { HeaderBag } from '../support/headers.js';
import { abortableSleep } from '../operation/Deadline.js';
import { HttpNetworkError } from '../errors/index.js';

export class FakeResponseSequence {
  constructor(items = []) { this.items = [...items]; this.index = 0; this.whenEmptyValue = null; }
  push(response) { this.items.push(response); return this; }
  pushStatus(status, body = null, headers = {}) { return this.push({ status, body, headers }); }
  pushError(error) { return this.push({ error }); }
  whenEmpty(response) { this.whenEmptyValue = response; return this; }
  next() { if (this.index < this.items.length) return this.items[this.index++]; if (this.whenEmptyValue != null) return this.whenEmptyValue; throw new HttpNetworkError('Fake response sequence is exhausted.', { code: 'HTTP_FAKE_SEQUENCE_EXHAUSTED' }); }
}

export class FakeTransport {
  constructor(options = {}) {
    this.isFake = true;
    this.routes = [];
    this.requests = [];
    this.preventStray = options.preventStray !== false;
    this.closed = false;
    this.stats = { requests: 0, matched: 0, stray: 0, failures: 0 };
  }

  fake(pattern = '*', response = { status: 200, body: null }, options = {}) {
    this.routes.push({ pattern, response, method: options.method ? String(options.method).toUpperCase() : null, once: options.once === true, used: 0 });
    return this;
  }
  sequence(pattern = '*', items = []) { const sequence = items instanceof FakeResponseSequence ? items : new FakeResponseSequence(items); this.fake(pattern, () => sequence.next()); return sequence; }
  preventStrayRequests(value = true) { this.preventStray = value; return this; }

  async request(request) {
    if (this.closed) throw new HttpNetworkError('Fake transport is closed.', { code: 'HTTP_FAKE_CLOSED' });
    const record = { method: request.method, url: request.url.href, headers: request.headers.toObject({ preserveArrays: true }), request, at: Date.now() };
    this.requests.push(record);
    this.stats.requests++;
    const route = this.routes.find((candidate) => (!candidate.method || candidate.method === request.method) && candidate.used < (candidate.once ? 1 : Number.POSITIVE_INFINITY) && match(candidate.pattern, request));
    if (!route) {
      this.stats.stray++;
      if (this.preventStray) throw new HttpNetworkError(`No fake response registered for ${request.method} ${request.url.href}.`, { code: 'HTTP_STRAY_REQUEST' });
      return responseObject(request, { status: 404, body: { error: 'No fake registered' } });
    }
    route.used++;
    this.stats.matched++;
    let definition = typeof route.response === 'function' ? await route.response(request, record) : route.response;
    if (definition instanceof FakeResponseSequence) definition = definition.next();
    if (definition?.delayMs) await abortableSleep(definition.delayMs, request.signal);
    if (definition?.error) { this.stats.failures++; throw definition.error instanceof Error ? definition.error : new HttpNetworkError(String(definition.error), { code: 'HTTP_FAKE_ERROR' }); }
    return responseObject(request, definition || {});
  }

  recorded(predicate = null) { return predicate ? this.requests.filter((entry) => predicate(entry.request, entry)) : this.requests.slice(); }
  assertSent(predicate, message = 'Expected HTTP request was not sent.') { if (!this.requests.some((entry) => predicate(entry.request, entry))) throw new Error(message); return true; }
  assertNotSent(predicate, message = 'Unexpected HTTP request was sent.') { if (this.requests.some((entry) => predicate(entry.request, entry))) throw new Error(message); return true; }
  assertSentCount(count) { if (this.requests.length !== count) throw new Error(`Expected ${count} HTTP requests, received ${this.requests.length}.`); return true; }
  assertNothingSent() { return this.assertSentCount(0); }
  diagnostics() { return { closed: this.closed, routes: this.routes.length, recorded: this.requests.length, stats: { ...this.stats } }; }
  close() { this.closed = true; }
}

function match(pattern, request) {
  if (typeof pattern === 'function') return !!pattern(request);
  if (pattern instanceof RegExp) return pattern.test(request.url.href);
  const value = String(pattern);
  if (value === '*') return true;
  if (!value.includes('*')) return request.url.href === value;
  const regex = new RegExp(`^${value.split('*').map(escapeRegex).join('.*')}$`);
  return regex.test(request.url.href);
}
function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function responseObject(request, definition) {
  const status = Number(definition.status) || 200;
  const headers = new HeaderBag(definition.headers || {});
  let body = definition.body ?? definition.data ?? null;
  if (body == null) body = Buffer.alloc(0);
  else if (!Buffer.isBuffer(body) && !(body instanceof Uint8Array) && typeof body !== 'string') { body = JSON.stringify(body); if (!headers.has('content-type')) headers.set('Content-Type', 'application/json; charset=utf-8'); }
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  headers.set('Content-Length', bytes.length);
  return {
    status,
    statusText: definition.statusText || '',
    headers,
    rawHeaders: [],
    trailers: new HeaderBag(),
    stream: Readable.from(definition.chunks || [bytes]),
    url: request.url.href,
    httpVersion: 'fake',
    timings: { startedAt: Date.now(), start: 0, headers: 0 },
    request: null,
  };
}
