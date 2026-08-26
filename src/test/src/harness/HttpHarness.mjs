'use strict';

import http from 'node:http';
import https from 'node:https';
import { once } from 'node:events';
import { isDeepStrictEqual } from 'node:util';

export class TestResponse {
  constructor({ status, headers, body, url }) { this.status = status; this.statusCode = status; this.headers = headers; this.body = body; this.url = url; }
  text(encoding = 'utf8') { return this.body.toString(encoding); }
  json() { return JSON.parse(this.text()); }
  header(name) { return this.headers[String(name).toLowerCase()]; }
  expectStatus(status) { if (this.status !== status) throw new Error(`Expected HTTP ${status}, received ${this.status}. Body: ${this.text().slice(0, 1000)}`); return this; }
  expectHeader(name, expected = undefined) { const value = this.header(name); if (value === undefined) throw new Error(`Expected response header '${name}'.`); if (expected !== undefined && String(value) !== String(expected)) throw new Error(`Expected header '${name}' to be '${expected}', received '${value}'.`); return this; }
  expectText(expected) {
    const value = this.text();
    if (expected instanceof RegExp) expected.lastIndex = 0;
    const pass = expected instanceof RegExp ? expected.test(value) : value === String(expected);
    if (!pass) throw new Error(`Unexpected response text. Expected ${expected}, received ${value.slice(0, 1000)}.`);
    return this;
  }
  expectJson(expected) {
    const value = this.json();
    if (!isDeepStrictEqual(value, expected)) throw new Error(`Unexpected JSON response. Expected ${JSON.stringify(expected)}, received ${JSON.stringify(value)}.`);
    return this;
  }
}

function requestUrl(url, options, body, signal) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const { maxResponseBytes = 16 * 1024 * 1024, ...requestOptions } = options;
    let settled = false;
    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      handler(value);
    };
    const request = client.request(url, { ...requestOptions, signal }, (response) => {
      const chunks = [];
      let bytes = 0;
      response.on('data', (chunk) => {
        if (settled) return;
        bytes += chunk.length;
        if (bytes > maxResponseBytes) {
          const error = new Error(`Response exceeds ${maxResponseBytes} bytes.`);
          error.code = 'RNT_HTTP_RESPONSE_TOO_LARGE';
          finish(reject, error);
          response.destroy();
          request.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.once('error', (error) => finish(reject, error));
      response.once('aborted', () => finish(reject, Object.assign(new Error('HTTP response was aborted.'), { code: 'RNT_HTTP_RESPONSE_ABORTED' })));
      response.once('end', () => finish(resolve, new TestResponse({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks), url: url.href })));
    });
    request.once('error', (error) => finish(reject, error));
    if (body != null) request.end(body);
    else request.end();
  });
}

export class HttpHarness {
  constructor(target, options = {}) {
    this.target = target;
    this.options = options;
    this.server = null;
    this.ownsServer = false;
    this.baseUrl = options.baseUrl || null;
  }

  async start() {
    if (this.baseUrl) return this;
    if (this.target?.address && this.target?.listening) this.server = this.target;
    else {
      const handler = typeof this.target === 'function'
        ? this.target
        : this.target?.handle?.bind(this.target) || this.target?.callback?.() || this.target?.listener;
      if (typeof handler !== 'function') throw new TypeError('HttpHarness requires a request handler, server, or baseUrl.');
      this.server = http.createServer((req, res) => Promise.resolve(handler(req, res)).catch((error) => { res.statusCode = 500; res.end(error?.stack || String(error)); }));
      this.ownsServer = true;
      this.server.listen(0, this.options.host || '127.0.0.1');
      await once(this.server, 'listening');
    }
    const address = this.server.address();
    const host = typeof address === 'object' && address.address === '::' ? '[::1]' : (typeof address === 'object' ? address.address : '127.0.0.1');
    this.baseUrl = `http://${host}:${address.port}`;
    return this;
  }

  async request(method, pathname = '/', options = {}) {
    await this.start();
    const url = new URL(pathname, this.baseUrl);
    const headers = { ...(options.headers || {}) };
    let body = options.body;
    if (options.json !== undefined) {
      body = Buffer.from(JSON.stringify(options.json));
      headers['content-type'] ||= 'application/json';
    } else if (typeof body === 'string') body = Buffer.from(body);
    if (body != null) headers['content-length'] ||= Buffer.byteLength(body);
    const controller = new AbortController();
    let timer;
    if (options.timeout) { timer = setTimeout(() => controller.abort(new Error(`HTTP request timed out after ${options.timeout}ms.`)), options.timeout); timer.unref?.(); }
    const signal = options.signal
      ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([options.signal, controller.signal]) : options.signal)
      : controller.signal;
    try { return await requestUrl(url, { method, headers, maxResponseBytes: options.maxResponseBytes }, body, signal); }
    finally { clearTimeout(timer); }
  }

  get(pathname, options) { return this.request('GET', pathname, options); }
  post(pathname, options) { return this.request('POST', pathname, options); }
  put(pathname, options) { return this.request('PUT', pathname, options); }
  patch(pathname, options) { return this.request('PATCH', pathname, options); }
  delete(pathname, options) { return this.request('DELETE', pathname, options); }

  async close() {
    if (!this.ownsServer || !this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}
