'use strict';

import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';

function securityHeaders(extra = {}) {
  return {
    'cache-control': 'no-store, max-age=0',
    pragma: 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ...extra,
  };
}

function sendJson(response, status, payload) {
  const body = Buffer.from(JSON.stringify(payload, null, 2));
  response.writeHead(status, securityHeaders({
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
  }));
  response.end(body);
}

export class SecurityOperationsStudioServer {
  constructor(options = {}) {
    this.manager = options.manager;
    this.host = String(options.host || '127.0.0.1');
    this.port = Number(options.port) || 0;
    this.token = String(options.token || crypto.randomBytes(32).toString('base64url'));
    this.server = null;
  }

  authorized(request) {
    const header = String(request.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token || token.length !== this.token.length) return false;
    return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(this.token));
  }

  async handle(request, response) {
    if (!this.authorized(request)) return sendJson(response, 401, { ok: false, error: 'unauthorized' });
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    try {
      if (url.pathname === '/api/doctor') return sendJson(response, 200, await this.manager.doctor());
      if (url.pathname === '/api/snapshot') return sendJson(response, 200, await this.manager.snapshot({ deep: false }));
      if (url.pathname === '/api/manifest') return sendJson(response, 200, await this.manager.manifestStatus());
      if (url.pathname === '/api/operations') return sendJson(response, 200, { operations: await this.manager.operationsList() });
      if (url.pathname === '/api/playbooks') return sendJson(response, 200, { playbooks: await this.manager.playbooksList() });
      return sendJson(response, 404, { ok: false, error: 'not-found' });
    } catch (error) {
      return sendJson(response, 500, { ok: false, error: error.message });
    }
  }

  async start(options = {}) {
    if (this.server) return this.address();
    if (!['127.0.0.1', '::1', 'localhost'].includes(this.host) && options.allowRemote !== true) {
      throw new Error('Remote Security Studio binding is disabled.');
    }
    options.assertTransportStartAllowed?.();
    this.server = http.createServer((request, response) => void this.handle(request, response));
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, resolve);
    });
    options.signal?.addEventListener('abort', () => void this.close(), { once: true });
    return this.address();
  }

  address() {
    const value = this.server?.address();
    const host = typeof value === 'object' && value ? value.address : this.host;
    const port = typeof value === 'object' && value ? value.port : this.port;
    return {
      host,
      port,
      token: this.token,
      url: `http://${host.includes(':') ? `[${host}]` : host}:${port}/api/doctor`,
    };
  }

  async close() {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(resolve));
  }
}
