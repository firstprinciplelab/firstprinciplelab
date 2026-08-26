'use strict';

import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export class StorageStudioServer {
  constructor(options = {}) {
    this.studio = options.studio;
    this.host = options.host || '127.0.0.1';
    this.port = Number.isSafeInteger(Number(options.port)) ? Number(options.port) : 0;
    this.token = options.token || randomBytes(24).toString('base64url');
    this.requireToken = options.requireToken !== false;
    this.transportGuard = options.transportGuard || null;
    this.server = null;
    this.address = null;
  }

  async start(options = {}) {
    if (this.server) return this.info();
    if (this.transportGuard) await this.transportGuard(options.app || this.studio?.app || null, 'storage:studio.listen', { automatic: false });
    if (!['127.0.0.1', '::1', 'localhost'].includes(this.host) && this.requireToken === false) throw new StorageStudioConfigurationError('Non-loopback Storage Studio listeners require token authentication.');
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(this.port, this.host, () => { this.server.off('error', reject); resolve(); }); });
    this.address = this.server.address();
    return this.info();
  }

  info() { const address = this.address || this.server?.address?.(); const port = typeof address === 'object' ? address.port : this.port; const host = this.host.includes(':') && !this.host.startsWith('[') ? `[${this.host}]` : this.host; return { ok: true, host: this.host, port, token: this.token, url: `http://${host}:${port}/?token=${encodeURIComponent(this.token)}` }; }

  async handle(req, res) {
    const nonce = randomBytes(16).toString('base64url');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('pragma', 'no-cache');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('content-security-policy', `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const supplied = url.searchParams.get('token') || req.headers['x-rawnode-storage-token'];
    if (this.requireToken && !safeEqual(supplied, this.token)) return this.json(res, 401, { ok: false, error: 'unauthorized' });
    try {
      if (url.pathname === '/api/health') return this.json(res, 200, await this.studio.health());
      if (url.pathname === '/api/assets') return this.json(res, 200, { ok: true, assets: await this.studio.listAssets() });
      if (url.pathname === '/api/collections') return this.json(res, 200, { ok: true, collections: await this.studio.listCollections() });
      if (url.pathname === '/api/mounts') return this.json(res, 200, { ok: true, mounts: this.studio.operations.mounts() });
      if (url.pathname === '/api/reconciliation') return this.json(res, 200, await this.studio.reconciler.plan({ limit: 100 }));
      if (url.pathname === '/') return this.html(res, 200, page(this.token, nonce));
      return this.json(res, 404, { ok: false, error: 'not found' });
    } catch (error) { return this.json(res, 500, { ok: false, error: { code: error?.code || null, message: error?.message || String(error) } }); }
  }
  json(res, status, value) { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(`${JSON.stringify(value, null, 2)}\n`); }
  html(res, status, value) { res.statusCode = status; res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(value); }
  async close() { if (!this.server) return; const server = this.server; this.server = null; this.address = null; await new Promise((resolve) => server.close(() => resolve())); }
}

function page(token, nonce) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RawNode Storage Studio</title><style>body{font-family:ui-monospace,monospace;margin:0;background:#111;color:#eee}main{max-width:1100px;margin:auto;padding:32px}h1{font-size:24px}pre{background:#191919;padding:18px;border:1px solid #333;overflow:auto;border-radius:8px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.card{background:#171717;border:1px solid #333;padding:16px;border-radius:10px}</style></head><body><main><h1>RawNode Storage Studio</h1><p>Read-only local storage diagnostics.</p><div class="grid" id="grid"></div><script nonce="${nonce}">const token=${JSON.stringify(token)};const endpoints=['health','assets','collections','mounts','reconciliation'];const grid=document.getElementById('grid');for(const name of endpoints){const card=document.createElement('section');card.className='card';const h=document.createElement('h2');h.textContent=name;const pre=document.createElement('pre');pre.textContent='Loading…';card.append(h,pre);grid.append(card);fetch('/api/'+name+'?token='+encodeURIComponent(token)).then(r=>r.json()).then(v=>{pre.textContent=JSON.stringify(v,null,2)}).catch(e=>{pre.textContent=e.message})}</script></main></body></html>`;
}

export default StorageStudioServer;
