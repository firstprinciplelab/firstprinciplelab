'use strict';

import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';
import { EditorStudioConfigurationError } from '../errors/EditorStudioError.js';
import { safeError } from '../support/index.js';

export class EditorStudioServer {
  constructor(options = {}) { this.studio = options.studio; this.host = options.host || '127.0.0.1'; this.port = Number(options.port) || 0; this.token = options.token || randomBytes(24).toString('base64url'); this.server = null; this.address = null; }
  async start(options = {}) {
    if (this.server?.listening) return this.snapshot();
    const host = options.host || this.host;
    const port = Number(options.port ?? this.port) || 0;
    const token = options.token || this.token;
    if (!isLoopback(host) && !token) throw new EditorStudioConfigurationError('Non-loopback Editor Studio listeners require an access token.', { code: 'EDITOR_STUDIO_TOKEN_REQUIRED' });
    this.host = host; this.port = port; this.token = token;
    this.server = createServer((request, response) => this.handle(request, response).catch((error) => this.error(response, error)));
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(port, host, resolve); });
    this.address = this.server.address();
    return this.snapshot();
  }
  async handle(request, response) {
    secure(response);
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (!this.authorized(request, url)) return json(response, 401, { ok: false, error: 'Unauthorized' });
    if (url.pathname === '/api/definitions') return json(response, 200, { ok: true, definitions: await this.studio.listDefinitions() });
    if (url.pathname === '/api/manifest') return json(response, 200, { ok: true, manifest: await this.studio.manifest.load({ required: false }) });
    if (url.pathname === '/api/stories') return json(response, 200, { ok: true, stories: await this.studio.listStories(url.searchParams.get('definition')) });
    if (url.pathname === '/api/preview') {
      const definition = url.searchParams.get('definition');
      const story = url.searchParams.get('story') || 'default';
      const rendered = await this.studio.render(definition, { story });
      return json(response, 200, rendered.toJSON());
    }
    if (url.pathname !== '/') return json(response, 404, { ok: false, error: 'Not found' });
    const nonce = randomBytes(16).toString('base64');
    response.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(page(nonce, this.token));
  }
  authorized(request, url) { if (!this.token) return isLoopback(this.host); const candidate = String(request.headers.authorization || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || ''; const left = Buffer.from(candidate); const right = Buffer.from(this.token); return left.length === right.length && timingSafeEqual(left, right); }
  async close() { if (!this.server) return; const server = this.server; this.server = null; await new Promise((resolve) => server.close(() => resolve())); }
  snapshot() { const address = this.address || this.server?.address?.(); const port = typeof address === 'object' ? address.port : this.port; return { ok: true, host: this.host, port, token: this.token, url: `http://${this.host.includes(':') ? `[${this.host}]` : this.host}:${port}/?token=${encodeURIComponent(this.token)}` }; }
  error(response, error) { json(response, error?.statusCode || 500, { ok: false, error: safeError(error) }); }
}
function isLoopback(host) { return ['127.0.0.1', '::1', 'localhost'].includes(String(host).toLowerCase()); }
function secure(response) { response.setHeader('Cache-Control', 'no-store'); response.setHeader('X-Content-Type-Options', 'nosniff'); response.setHeader('Referrer-Policy', 'no-referrer'); response.setHeader('Cross-Origin-Resource-Policy', 'same-origin'); }
function json(response, status, value) { response.statusCode = status; response.setHeader('Content-Type', 'application/json; charset=utf-8'); response.end(JSON.stringify(value)); }
function page(nonce, token) { return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RawNode Editor Studio</title><style nonce="${nonce}">body{font:14px system-ui;margin:0;background:#0d1117;color:#e6edf3}header{padding:16px 24px;border-bottom:1px solid #30363d}main{display:grid;grid-template-columns:320px 1fr;min-height:calc(100vh - 58px)}aside{padding:16px;border-right:1px solid #30363d;overflow:auto}.item{width:100%;text-align:left;padding:10px;margin:4px 0;background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:6px}article{padding:24px;overflow:auto}pre{white-space:pre-wrap;background:#161b22;padding:16px;border-radius:8px}</style></head><body><header><strong>RawNode Editor Studio</strong></header><main><aside id="definitions"></aside><article><h1 id="title">Select an editor definition</h1><div id="preview"></div><pre id="report"></pre></article></main><script nonce="${nonce}">const token=${JSON.stringify(token)};const headers={Authorization:'Bearer '+token};const list=document.getElementById('definitions');const title=document.getElementById('title');const preview=document.getElementById('preview');const report=document.getElementById('report');fetch('/api/definitions',{headers}).then(r=>r.json()).then(data=>{for(const item of data.definitions||[]){const b=document.createElement('button');b.className='item';b.textContent=item.id+' — '+(item.className||'');b.onclick=()=>load(item.id);list.append(b)}});async function load(id){const r=await fetch('/api/preview?definition='+encodeURIComponent(id),{headers});const data=await r.json();title.textContent=id;preview.replaceChildren();const frame=document.createElement('iframe');frame.setAttribute('sandbox','');frame.style.cssText='width:100%;min-height:500px;border:1px solid #30363d;background:white';frame.srcdoc=data.formats?.page||data.formats?.html||'';preview.append(frame);report.textContent=JSON.stringify(data.report||{},null,2)}</script></body></html>`; }
export default EditorStudioServer;
