'use strict';

import http from 'node:http';
import { token, secureEqual, stableJson, resolveService } from '../support/index.js';
import { LiveStudioPolicyError } from '../errors/LiveStudioError.js';

function loopback(host) { return ['127.0.0.1', '::1', 'localhost'].includes(String(host)); }
function json(response, status, value) {
  const body = `${stableJson(value, 2)}\n`;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin',
  }); response.end(body);
}

export class LiveStudioServer {
  constructor({ app = null, manager, host = '127.0.0.1', port = 0, accessToken = null } = {}) {
    this.app = app; this.manager = manager; this.host = host; this.port = Number(port) || 0;
    this.token = accessToken || token(24); this.server = null; this.started = false;
  }

  authorize(request) {
    const header = request.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
    return secureEqual(bearer, this.token);
  }

  async start({ signal = null } = {}) {
    if (this.started) return this.address();
    if (!loopback(this.host) && !this.token) throw new LiveStudioPolicyError('Non-loopback Live Studio requires authentication.');
    const guard = resolveService(this.app, ['runtime.start.guard', 'console.runtime.start.guard'], null);
    if (typeof guard?.assertTransportStartAllowed === 'function') guard.assertTransportStartAllowed('live:studio');
    this.server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
        if (url.pathname !== '/' && !this.authorize(request)) return json(response, 401, { ok: false, error: 'unauthorized' });
        if (url.pathname === '/api/health') return json(response, 200, await this.manager.health());
        if (url.pathname === '/api/manifest') return json(response, 200, await this.manager.manifest.build());
        if (url.pathname === '/api/components') return json(response, 200, { ok: true, components: (await this.manager.registry.discover()).map((item) => item.toJSON()) });
        if (url.pathname.startsWith('/api/preview/')) {
          const component = decodeURIComponent(url.pathname.slice('/api/preview/'.length));
          return json(response, 200, await this.manager.preview.render(component, url.searchParams.get('story') || 'default'));
        }
        const nonce = token(16);
        const body = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RawNode Live Studio</title></head><body><main><h1>RawNode Live Studio</h1><p>Read-only component catalog and diagnostics.</p><pre id="output">Loading…</pre></main><script nonce="${nonce}">const p=new URLSearchParams(location.hash.slice(1));const t=p.get('token')||'';history.replaceState(null,'',location.pathname);fetch('/api/health',{headers:{authorization:'Bearer '+t}}).then(r=>r.json()).then(v=>document.getElementById('output').textContent=JSON.stringify(v,null,2));</script></body></html>`;
        response.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(body),
          'cache-control': 'no-store', 'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'`,
          'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY',
        }); response.end(body);
      } catch (error) { json(response, 500, { ok: false, error: error.message }); }
    });
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, resolve);
    });
    this.started = true;
    signal?.addEventListener?.('abort', () => this.close(), { once: true });
    return this.address();
  }

  address() {
    const address = this.server?.address();
    const port = typeof address === 'object' && address ? address.port : this.port;
    return { ok: this.started, host: this.host, port, url: `http://${this.host}:${port}/#token=${this.token}`, token: this.token };
  }

  async close() {
    if (!this.server) return;
    const server = this.server; this.server = null; this.started = false;
    await new Promise((resolve) => server.close(() => resolve()));
  }
}
export default LiveStudioServer;
