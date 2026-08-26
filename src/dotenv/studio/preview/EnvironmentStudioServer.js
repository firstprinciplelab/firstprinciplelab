'use strict';

import http from 'node:http';
import { token, secureEqual, stableJson } from '../support/index.js';
import { EnvironmentStudioPolicyError } from '../errors/EnvironmentStudioError.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

function json(res, status, value, nonce) {
  const body = `${stableJson(value, 2)}\n`;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store, max-age=0',
    pragma: 'no-cache',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'content-security-policy': `default-src 'none'; frame-ancestors 'none'; script-src 'nonce-${nonce}'`,
  });
  res.end(body);
}

export class EnvironmentStudioServer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.manager = options.manager;
    this.host = String(options.host || '127.0.0.1');
    this.port = Math.max(0, Number(options.port) || 0);
    this.requireToken = options.requireToken !== false;
    this.readOnly = options.readOnly !== false;
    this.allowRemote = options.allowRemote === true;
    this.token = options.token || token(32);
    this.server = null;
  }

  authorize(req) {
    if (!this.requireToken) return true;
    const header = String(req.headers.authorization || '');
    return header.startsWith('Bearer ') && secureEqual(header.slice(7), this.token);
  }

  async route(req, res) {
    const nonce = token(12);
    if (!this.authorize(req)) return json(res, 401, { ok: false, error: 'unauthorized' }, nonce);
    if (req.method !== 'GET' && this.readOnly) return json(res, 405, { ok: false, error: 'read-only' }, nonce);
    const url = new URL(req.url, `http://${this.host}`);
    try {
      if (url.pathname === '/health') return json(res, 200, await this.manager.health(), nonce);
      if (url.pathname === '/snapshot') return json(res, 200, await this.manager.snapshot(), nonce);
      if (url.pathname === '/modules') return json(res, 200, { modules: this.manager.modules() }, nonce);
      if (url.pathname === '/variables') return json(res, 200, { variables: this.manager.variables().map(({ default: _default, ...item }) => item) }, nonce);
      if (url.pathname === '/source-plan') return json(res, 200, await this.manager.sourcePlan(), nonce);
      if (url.pathname === '/restart-plan') return json(res, 200, await this.manager.restartPlan(), nonce);
      if (url.pathname === '/secrets') return json(res, 200, await this.manager.secretReport(), nonce);
      return json(res, 404, { ok: false, error: 'not-found' }, nonce);
    } catch (error) {
      return json(res, 500, { ok: false, error: error.message, code: error.code || 'ENVIRONMENT_STUDIO_SERVER_ERROR' }, nonce);
    }
  }

  async start() {
    if (this.server) return this.address();
    if (!this.allowRemote && !LOOPBACK.has(this.host)) throw new EnvironmentStudioPolicyError(`Environment Studio refuses remote host [${this.host}] unless ENVIRONMENT_STUDIO_ALLOW_REMOTE=true.`);
    this.server = http.createServer((req, res) => void this.route(req, res));
    this.server.requestTimeout = 15_000;
    this.server.headersTimeout = 10_000;
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(this.port, this.host, resolve); });
    return this.address();
  }

  address() {
    const address = this.server?.address();
    const port = typeof address === 'object' && address ? address.port : this.port;
    return Object.freeze({ host: this.host, port, url: `http://${this.host}:${port}`, token: this.token, readOnly: this.readOnly });
  }

  async stop() {
    if (!this.server) return;
    const server = this.server; this.server = null;
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

export default EnvironmentStudioServer;
