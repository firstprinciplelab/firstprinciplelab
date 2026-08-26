'use strict';

import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export class FrontendStudioServer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.manager = options.manager || null;
    this.host = options.host || '127.0.0.1';
    this.port = Number(options.port || 0);
    this.server = null;
    this.token = null;
    this.startedAt = null;
  }
  async start(options = {}) {
    if (this.server?.listening) return this.snapshot();
    const host = String(options.host || this.host || '127.0.0.1');
    const port = Math.max(0, Math.min(65535, Number(options.port ?? this.port) || 0));
    const loopback = isLoopback(host);
    const token = String(options.token || randomBytes(24).toString('base64url'));
    if (!loopback && !token) throw new Error('Frontend Studio requires authentication on non-loopback hosts.');
    await assertStartAllowed(this.app, 'frontend.studio.listen');
    this.token = token;
    this.server = http.createServer((request, response) => this._handle(request, response));
    this.server.keepAliveTimeout = 5_000;
    this.server.headersTimeout = 10_000;
    this.server.requestTimeout = 15_000;
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(port, host, () => { this.server.off('error', reject); resolve(); }); });
    this.startedAt = new Date().toISOString();
    return this.snapshot();
  }
  async close() { const server = this.server; this.server = null; if (!server) return; await new Promise((resolve) => server.close(() => resolve())); }
  snapshot() { const address = this.server?.address?.(); const host = typeof address === 'object' && address ? address.address : this.host; const port = typeof address === 'object' && address ? address.port : this.port; return Object.freeze({ ok: true, listening: !!this.server?.listening, host, port, url: `http://${displayHost(host)}:${port}/#token=${encodeURIComponent(this.token || '')}`, token: this.token, startedAt: this.startedAt }); }
  async _handle(request, response) {
    const nonce = randomBytes(18).toString('base64url');
    securityHeaders(response, nonce);
    const url = new URL(request.url || '/', 'http://localhost');
    const supplied = request.headers.authorization?.replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '';
    if (!safeEqual(supplied, this.token)) return json(response, 401, { ok: false, error: 'Unauthorized' });
    if (request.method !== 'GET') return json(response, 405, { ok: false, error: 'Method not allowed' });
    if (url.pathname === '/api/manifest') return json(response, 200, await this.manager?.manifest?.load?.().catch(() => null));
    if (url.pathname === '/api/health') return json(response, 200, await this.manager?.health?.());
    if (url.pathname === '/api/catalog') return json(response, 200, await this.manager?.catalog?.());
    if (url.pathname === '/') { response.statusCode = 200; response.setHeader('content-type', 'text/html; charset=utf-8'); return response.end(page(nonce)); }
    return json(response, 404, { ok: false, error: 'Not found' });
  }
}
async function assertStartAllowed(app, operation) {
  try {
    const module = await import('../../../foundation/lifecycle/InvocationContext.js');
    module.assertTransportStartAllowed?.(app, operation);
    return;
  } catch (error) {
    if (error?.code === 'RUNTIME_START_DENIED') throw error;
    const guard = app?.tryResolve?.('runtime.start.guard', null) || app?.container?.tryResolve?.('runtime.start.guard', null);
    guard?.assertTransport?.(operation);
  }
}
function page(nonce) { return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RawNode Frontend Studio</title><style nonce="${escapeHtml(nonce)}">body{font:15px system-ui;background:#101014;color:#f7f7fb;margin:0}main{max-width:1000px;margin:auto;padding:2rem}section{background:#19191f;border:1px solid #30303a;border-radius:12px;padding:1rem;margin:1rem 0}pre{white-space:pre-wrap;overflow:auto}</style></head><body><main><h1>RawNode Frontend Studio</h1><p>Read-only application, manifest, hydration, asset, and security diagnostics.</p><section><h2>Health</h2><pre id="health">Loading…</pre></section><section><h2>Catalog</h2><pre id="catalog">Loading…</pre></section></main><script nonce="${escapeHtml(nonce)}" type="module">const fragment=new URLSearchParams(location.hash.slice(1));const token=fragment.get('token')||'';history.replaceState(null,'',location.pathname);const headers={authorization:'Bearer '+token};for(const id of ['health','catalog']){fetch('/api/'+id,{headers}).then(r=>r.json()).then(v=>document.getElementById(id).textContent=JSON.stringify(v,null,2)).catch(e=>document.getElementById(id).textContent=e.message)}</script></body></html>`; }
function securityHeaders(response, nonce) { response.setHeader('cache-control', 'no-store'); response.setHeader('pragma', 'no-cache'); response.setHeader('x-content-type-options', 'nosniff'); response.setHeader('referrer-policy', 'no-referrer'); response.setHeader('x-frame-options', 'DENY'); response.setHeader('cross-origin-opener-policy', 'same-origin'); response.setHeader('cross-origin-resource-policy', 'same-origin'); response.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()'); response.setHeader('content-security-policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`); }
function escapeHtml(value) { return String(value || '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])); }
function json(response, status, value) { response.statusCode = status; response.setHeader('content-type', 'application/json; charset=utf-8'); response.end(`${JSON.stringify(value, null, 2)}\n`); }
function isLoopback(host) { return host === 'localhost' || host === '::1' || host === '127.0.0.1' || host.startsWith('127.'); }
function displayHost(host) { return isIP(host) === 6 ? `[${host}]` : host; }
function safeEqual(left, right) { const a = Buffer.from(String(left || '')); const b = Buffer.from(String(right || '')); return a.length === b.length && a.length > 0 && timingSafeEqual(a, b); }
export default FrontendStudioServer;
