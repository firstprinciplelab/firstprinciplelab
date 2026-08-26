'use strict';

import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';
import { PhoneStudioConfigurationError } from '../errors/PhoneStudioError.js';
import { clone, safeError } from '../support/index.js';

export class PhoneStudioServer {
  constructor(options = {}) {
    this.studio = options.studio || null;
    this.host = options.host || '127.0.0.1';
    this.port = Number.isSafeInteger(Number(options.port)) ? Number(options.port) : 0;
    this.token = options.token || randomBytes(24).toString('base64url');
    this.authExplicitlyDisabled = options.requireToken === false;
    this.requireToken = options.requireToken !== false || !isLoopback(this.host);
    this.server = null;
    this.address = null;
  }
  async start() {
    if (this.server) return this.snapshot();
    if (!this.studio) throw new PhoneStudioConfigurationError('Phone Studio server requires a PhoneStudioManager.');
    if (!isLoopback(this.host) && this.authExplicitlyDisabled) {
      throw new PhoneStudioConfigurationError(
        'Non-loopback Phone Studio listeners require token authentication.',
        { code: 'PHONE_STUDIO_AUTH_REQUIRED' },
      );
    }
    this.server = createServer((req, res) => { void this._handle(req, res); });
    await new Promise((resolve, reject) => {
      const onError = (error) => { cleanup(); reject(error); };
      const onListening = () => { cleanup(); resolve(); };
      const cleanup = () => { this.server.off('error', onError); this.server.off('listening', onListening); };
      this.server.once('error', onError);
      this.server.once('listening', onListening);
      this.server.listen(this.port, this.host);
    });
    this.address = this.server.address();
    return this.snapshot();
  }
  async close() {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(() => resolve()));
    this.address = null;
  }
  snapshot() {
    const address = this.address || this.server?.address?.() || null;
    return { listening: !!this.server, host: address?.address || this.host, port: address?.port || this.port, token: this.requireToken ? this.token : null, url: address ? `http://${formatHost(address.address)}:${address.port}/?token=${encodeURIComponent(this.token)}` : null };
  }
  async _handle(req, res) {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (this.requireToken && !authorized(req, url, this.token)) return json(res, 401, { ok: false, error: 'unauthorized' });
      setSecurityHeaders(res);
      if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' });
      if (url.pathname === '/api/health') return json(res, 200, await this.studio.health());
      if (url.pathname === '/api/messages') return json(res, 200, { ok: true, messages: await this.studio.list() });
      if (url.pathname === '/api/stories') return json(res, 200, { ok: true, stories: await this.studio.stories(url.searchParams.get('definition')) });
      if (url.pathname === '/api/render') {
        const definition = url.searchParams.get('definition');
        if (!definition) return json(res, 400, { ok: false, error: 'definition_required' });
        const rendered = await this.studio.renderNamed(definition, { story: url.searchParams.get('story') || 'default' });
        return json(res, 200, rendered.toJSON({ includeBody: true }));
      }
      if (url.pathname === '/' || url.pathname === '/index.html') return html(res, ui(this.requireToken ? this.token : ''));
      return json(res, 404, { ok: false, error: 'not_found' });
    } catch (error) { return json(res, 500, { ok: false, error: safeError(error) }); }
  }
}

function authorized(req, url, expected) {
  const supplied = req.headers['x-rawnode-studio-token'] || url.searchParams.get('token') || '';
  const left = Buffer.from(String(supplied)); const right = Buffer.from(String(expected));
  return left.length === right.length && timingSafeEqual(left, right);
}
function setSecurityHeaders(res) { res.setHeader('cache-control', 'no-store'); res.setHeader('content-security-policy', "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('x-frame-options', 'DENY'); res.setHeader('referrer-policy', 'no-referrer'); }
function json(res, status, body) { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(clone(body))); }
function html(res, body) { res.statusCode = 200; res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(body); }
function isLoopback(host) { return ['127.0.0.1', '::1', 'localhost'].includes(String(host).toLowerCase()); }
function formatHost(host) { return String(host).includes(':') ? `[${host}]` : host; }
function ui(token) { return `<!doctype html><html><head><meta charset="utf-8"><title>RawNode Phone Studio</title><style>body{font-family:system-ui;background:#101114;color:#f4f4f5;margin:0;padding:2rem}main{max-width:1000px;margin:auto}select,button{padding:.7rem;background:#1f2025;color:#fff;border:1px solid #3f414a;border-radius:.5rem}pre{white-space:pre-wrap;background:#191a1f;padding:1rem;border-radius:.75rem}small{color:#a1a1aa}</style></head><body><main><h1>RawNode Phone Studio</h1><p><small>Read-only, local, token-authenticated message preview.</small></p><select id="message"></select><select id="story"><option>default</option></select><button id="render">Render</button><h2>Message</h2><pre id="output">Loading…</pre></main><script>const token=${JSON.stringify(token)};const q=(p)=>fetch(p+(p.includes('?')?'&':'?')+'token='+encodeURIComponent(token)).then(r=>r.json());const message=document.getElementById('message'),story=document.getElementById('story'),output=document.getElementById('output');q('/api/messages').then(x=>{message.replaceChildren(...x.messages.map(m=>new Option(m.name,m.name)));output.textContent='Select a message.'});document.getElementById('render').onclick=()=>q('/api/render?definition='+encodeURIComponent(message.value)+'&story='+encodeURIComponent(story.value)).then(x=>output.textContent=x.text||JSON.stringify(x,null,2));</script></body></html>`; }

export default PhoneStudioServer;
