'use strict';

import { EventEmitter, once } from 'node:events';
import { createSessionMiddleware } from '../middleware.js';
import { runWithSessionContext } from '../context.js';

export class SessionTestResponse extends EventEmitter {
  constructor() {
    super();
    this.headers = new Map();
    this.headersSent = false;
    this.statusCode = 200;
    this.body = [];
    this.finished = false;
  }
  setHeader(name, value) { this.headers.set(String(name).toLowerCase(), value); }
  getHeader(name) { return this.headers.get(String(name).toLowerCase()); }
  removeHeader(name) { this.headers.delete(String(name).toLowerCase()); }
  writeHead(statusCode, headers = undefined) { this.statusCode = Number(statusCode) || 200; if (headers) for (const [key, value] of Object.entries(headers)) this.setHeader(key, value); this.headersSent = true; return this; }
  flushHeaders() { this.headersSent = true; return this; }
  write(chunk) { this.headersSent = true; if (chunk != null) this.body.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); return true; }
  end(chunk) { if (chunk != null) this.write(chunk); this.headersSent = true; this.finished = true; queueMicrotask(() => this.emit('finish')); return this; }
  json() { const value = this.text(); return value ? JSON.parse(value) : null; }
  text() { return Buffer.concat(this.body).toString('utf8'); }
}

export class SessionRequestHarness {
  constructor(options = {}) {
    this.manager = options.manager || options.middleware?.manager || null;
    this.middleware = options.middleware || createSessionMiddleware(options);
    this.cookieJar = new Map();
    this.secure = options.secure === true;
  }

  cookieHeader() { return [...this.cookieJar].map(([name, value]) => `${name}=${value}`).join('; '); }
  setCookie(name, value) { this.cookieJar.set(String(name), String(value)); return this; }
  forgetCookie(name) { this.cookieJar.delete(String(name)); return this; }
  clearCookies() { this.cookieJar.clear(); return this; }

  async open(options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!headers.cookie && this.cookieJar.size) headers.cookie = this.cookieHeader();
    const req = {
      method: options.method || 'GET',
      url: options.url || '/',
      headers,
      socket: { encrypted: options.secure ?? this.secure, remoteAddress: options.remoteAddress || '127.0.0.1' },
      ...(options.request || {}),
    };
    const res = options.response || new SessionTestResponse();
    let nextError = null;
    await this.middleware(req, res, (error) => { nextError = error || null; });
    res.sessionCoordinator = req.sessionCoordinator || null;
    if (nextError) throw nextError;
    return { req, res, session: req.session, finish: () => this.finish(res) };
  }

  async finish(response, body = undefined) {
    const done = once(response, 'finish');
    response.end(body);
    await done;
    this.absorb(response.getHeader('set-cookie'));
    await response.sessionCoordinator?.wait?.();
    return response;
  }

  absorb(setCookie) {
    for (const header of Array.isArray(setCookie) ? setCookie : (setCookie ? [setCookie] : [])) {
      const pair = String(header).split(';', 1)[0];
      const split = pair.indexOf('=');
      if (split <= 0) continue;
      const name = pair.slice(0, split);
      const value = pair.slice(split + 1);
      const expired = /(?:^|;)\s*Max-Age=0(?:;|$)/i.test(String(header));
      if (expired || value === '') this.cookieJar.delete(name);
      else this.cookieJar.set(name, value);
    }
    return this;
  }

  async request(options = {}, callback = null) {
    const context = await this.open(options);
    if (typeof callback === 'function') {
      await runWithSessionContext({
        session: context.session,
        request: context.req,
        response: context.res,
        manager: context.req.sessionManager || this.manager,
        coordinator: context.req.sessionCoordinator,
        requestId: context.req.requestId || context.req.id || null,
        tenantId: context.req.tenantId || context.req.tenant?.id || null,
      }, () => callback(context.session, context.req, context.res));
    }
    await context.finish();
    return context;
  }

  async close() { await this.middleware.close?.(); }
}

export default SessionRequestHarness;
