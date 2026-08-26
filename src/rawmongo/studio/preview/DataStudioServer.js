'use strict';

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { integer, secureEqual, token } from '../support/index.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export class DataStudioServer {
  constructor(options = {}) {
    this.manager = options.manager;
    this.host = options.host || '127.0.0.1';
    this.port = integer(options.port, 0, { min: 0, max: 65535 });
    this.token = options.token || token(24);
    this.readOnly = options.readOnly !== false;
    this.allowRemote = options.allowRemote === true;
    this.server = null;
    this.transportGuard = options.transportGuard || null;
  }

  async start(options = {}) {
    if (this.server) return this.address();
    if (!this.allowRemote && !LOOPBACK.has(this.host)) {
      throw new Error('Data Studio remote binding is disabled. Bind to loopback or explicitly enable DATA_STUDIO_ALLOW_REMOTE.');
    }

    const guard = this.transportGuard || await loadTransportGuard();
    guard?.(this.manager?.app, 'data-studio.listen', {
      owner: 'command',
      automatic: false,
      host: this.host,
      port: this.port,
    });

    this.server = http.createServer((req, res) => this.handle(req, res));
    this.server.keepAliveTimeout = 5_000;
    this.server.headersTimeout = 10_000;
    this.server.requestTimeout = 15_000;
    this.server.maxRequestsPerSocket = 1_000;

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, resolve);
    });

    options.signal?.addEventListener?.(
      'abort',
      () => this.close().catch(() => {}),
      { once: true },
    );

    return this.address();
  }

  address() {
    const address = this.server?.address();
    const port = typeof address === 'object' ? address.port : this.port;
    return Object.freeze({
      ok: true,
      host: this.host,
      port,
      url: `http://${this.host}:${port}/#token=${this.token}`,
      token: this.token,
      readOnly: this.readOnly,
    });
  }

  async close() {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(resolve));
  }

  async handle(req, res) {
    const nonce = randomBytes(18).toString('base64url');
    security(res, nonce);

    if (req.url === '/' && req.method === 'GET') return html(res, shell(nonce));
    if (req.url === '/studio.js' && req.method === 'GET') return javascript(res, studioScript());
    if (!authorized(req, this.token)) return json(res, 401, { ok: false, error: 'unauthorized' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { ok: false, error: 'read-only' });

    try {
      if (req.url === '/api/health') return json(res, 200, await this.manager.health());
      if (req.url === '/api/manifest') return json(res, 200, await this.manager.buildManifest({ refresh: true }));
      if (req.url === '/api/models') return json(res, 200, { ok: true, models: await this.manager.list('model', { refresh: true }) });
      if (req.url === '/api/relations') return json(res, 200, this.manager.relationGraph(await this.manager.list('model', { refresh: true })));
      if (req.url === '/api/diagnostics') return json(res, 200, await this.manager.doctor({ refresh: true }));
      return json(res, 404, { ok: false, error: 'not-found' });
    } catch (error) {
      return json(res, 500, {
        ok: false,
        error: error.code || error.name,
        message: error.message,
      });
    }
  }
}

function authorized(req, expected) {
  const value = req.headers.authorization || '';
  return value.startsWith('Bearer ') && secureEqual(value.slice(7), expected);
}

function security(res, nonce) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
}

function json(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}
function html(res, value) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(value);
}
function javascript(res, value) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.end(value);
}

function studioScript() {
  return `(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
    history.replaceState(null, '', location.pathname);
    document.getElementById('load').addEventListener('click', async () => {
      const out = document.getElementById('out');
      try {
        const response = await fetch('/api/diagnostics', {
          headers: { authorization: 'Bearer ' + token },
        });
        out.textContent = JSON.stringify(await response.json(), null, 2);
      } catch (error) {
        out.textContent = error.stack || String(error);
      }
    });
  })();`;
}

function shell(nonce) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RawNode Data Studio</title><style nonce="${nonce}">body{font:14px system-ui;background:#0b1020;color:#eaf0ff;margin:0;padding:2rem}pre{white-space:pre-wrap;background:#111a32;padding:1rem;border-radius:12px}button{padding:.7rem 1rem}</style></head><body><h1>RawNode Data Studio</h1><p>Read-only local control plane.</p><button id="load">Load diagnostics</button><pre id="out">Token is read from the URL fragment.</pre><script src="/studio.js"></script></body></html>`;
}

async function loadTransportGuard() {
  try {
    const module = await import('../../../foundation/lifecycle/InvocationContext.js');
    return module.assertTransportStartAllowed || null;
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') return null;
    throw error;
  }
}

export default DataStudioServer;
