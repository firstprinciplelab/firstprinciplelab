'use strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { token, secureEqual, deepFreeze, stableJson } from '../support/index.js';
import { assertTransportStartAllowed } from '../../../foundation/lifecycle/InvocationContext.js';

export class SdspaStudioServer {
  constructor(options = {}) { this.app = options.app || null; this.manager = options.manager; this.host = options.host || '127.0.0.1'; this.port = Number(options.port || 0); this.requireToken = options.requireToken !== false; this.token = options.token || token(24); this.server = null; this.address = null; }
  async start(options = {}) {
    if (this.server) return this.snapshot();
    const host = options.host || this.host; const port = Number(options.port ?? this.port); const authToken = options.token || this.token;
    if (!isLoopback(host) && !this.requireToken) throw new Error('SDSPA Studio authentication cannot be disabled outside loopback.');
    assertTransportStartAllowed(this.app, 'sdspa:studio');
    this.token = authToken;
    this.server = http.createServer((req, res) => this._handle(req, res).catch((error) => respond(res, 500, { ok: false, error: { code: error.code || 'SDSPA_STUDIO_SERVER_ERROR', message: error.message } })));
    this.server.on('clientError', (_error, socket) => socket.destroy());
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(port, host, resolve); });
    const address = this.server.address(); this.address = { host, port: typeof address === 'object' ? address.port : port, token: this.token };
    options.signal?.addEventListener?.('abort', () => this.close(), { once: true });
    return this.snapshot();
  }
  async close() { const server = this.server; this.server = null; if (!server) return false; await new Promise((resolve) => server.close(() => resolve())); this.address = null; return true; }
  snapshot() { const address = this.address; return deepFreeze({ running: Boolean(this.server), host: address?.host || this.host, port: address?.port || this.port, url: address ? `http://${address.host}:${address.port}/#token=${encodeURIComponent(this.token)}` : null, token: address ? this.token : null }); }
  async _handle(req, res) {
    securityHeaders(res);
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (req.method !== 'GET') return respond(res, 405, { ok: false, error: 'Method Not Allowed' });
    if (url.pathname === '/') return html(res, shell());
    if (!this._authorized(req)) return respond(res, 401, { ok: false, error: 'Unauthorized' });
    if (url.pathname === '/api/health') return respond(res, 200, await this.manager.health());
    if (url.pathname === '/api/catalog') return respond(res, 200, await this.manager.catalog());
    if (url.pathname === '/api/manifest') return respond(res, 200, await this.manager.manifest.build());
    if (url.pathname === '/api/preview') return respond(res, 200, await this.manager.preview.render(url.searchParams.get('page'), url.searchParams.get('story') || 'default'));
    return respond(res, 404, { ok: false, error: 'Not Found' });
  }
  _authorized(req) { if (!this.requireToken) return true; const authorization = String(req.headers.authorization || ''); const value = authorization.startsWith('Bearer ') ? authorization.slice(7) : req.headers['x-rawnode-studio-token']; return secureEqual(value, this.token); }
}
function isLoopback(host) { return ['127.0.0.1', '::1', 'localhost'].includes(String(host).toLowerCase()); }
function securityHeaders(res) { const nonce = randomBytes(16).toString('base64url'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin'); res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); res.setHeader('Content-Security-Policy', `default-src 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'`); res.__nonce = nonce; }
function respond(res, status, value) { const body = `${stableJson(value, 2)}\n`; res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Content-Length', Buffer.byteLength(body)); res.end(body); }
function html(res, body) { const value = body.replaceAll('__NONCE__', res.__nonce || ''); res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Content-Length', Buffer.byteLength(value)); res.end(value); }
function shell() { return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RawNode SDSPA Studio</title><style nonce="__NONCE__">body{font-family:system-ui;background:#0a0f18;color:#e8f0ff;margin:0;padding:2rem}pre{white-space:pre-wrap;background:#101a28;padding:1rem;border-radius:.75rem}button{padding:.65rem 1rem}</style></head><body><h1>RawNode SDSPA Studio</h1><p>Read-only application, page, layout, region, module, asset, lifecycle, and security diagnostics.</p><button id="load">Load catalog</button><pre id="out">Token is read from the URL fragment.</pre><script nonce="__NONCE__">const token=new URLSearchParams(location.hash.slice(1)).get('token');history.replaceState(null,'',location.pathname);document.getElementById('load').onclick=async()=>{const r=await fetch('/api/catalog',{headers:{Authorization:'Bearer '+token}});document.getElementById('out').textContent=JSON.stringify(await r.json(),null,2)};</script></body></html>`; }
export default SdspaStudioServer;
