'use strict';

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { PaymentStudioServerError } from '../errors/PaymentStudioError.js';
import { secureEqual } from '../support/index.js';

export class PaymentStudioServer {
  constructor(options = {}) {
    this.studio = options.studio || null;
    this.host = options.host || process.env.PAYMENT_STUDIO_HOST || '127.0.0.1';
    this.port = Number(options.port ?? process.env.PAYMENT_STUDIO_PORT ?? 0);
    this.requireToken = options.requireToken !== false;
    this.token = options.token || process.env.PAYMENT_STUDIO_TOKEN || randomBytes(24).toString('base64url');
    this.logger = options.logger || console;
    this.server = null;
    this.address = null;
    this._starting = null;
    this._closing = null;

    if (!isLoopback(this.host) && !this.requireToken) {
      throw new PaymentStudioServerError('Non-loopback Payment Studio requires token authentication.', {
        code: 'PAYMENT_STUDIO_TOKEN_REQUIRED',
      });
    }
  }

  async start() {
    if (this.server?.listening) return this;
    if (this._starting) return await this._starting;

    this._starting = (async () => {
      if (!this.studio) {
        throw new PaymentStudioServerError('Payment Studio manager is required.', {
          code: 'PAYMENT_STUDIO_MANAGER_REQUIRED',
        });
      }

      const server = http.createServer((req, res) => {
        void this.handle(req, res);
      });
      server.keepAliveTimeout = 5_000;
      server.headersTimeout = 10_000;
      server.requestTimeout = 15_000;
      server.maxHeadersCount = 100;
      server.on('clientError', (_error, socket) => {
        socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      });

      this.server = server;
      server.listen({ host: this.host, port: this.port, exclusive: true });
      await once(server, 'listening');
      this.address = server.address();
      return this;
    })().catch((error) => {
      this.server?.close?.();
      this.server = null;
      throw error;
    }).finally(() => {
      this._starting = null;
    });

    return await this._starting;
  }

  url(options = {}) {
    if (!this.address) return null;
    const host = this.address.address === '::' ? '127.0.0.1' : this.address.address;
    const base = `http://${host}:${this.address.port}/`;
    return options.includeToken === true && this.requireToken
      ? `${base}?token=${encodeURIComponent(this.token)}`
      : base;
  }

  async close() {
    if (!this.server) return;
    if (this._closing) return await this._closing;
    const server = this.server;
    this._closing = new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeIdleConnections?.();
    }).finally(() => {
      this.server = null;
      this.address = null;
      this._closing = null;
    });
    return await this._closing;
  }

  async handle(req, res) {
    secureHeaders(res);
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (this.requireToken && !authorized(req, url, this.token)) {
        return sendJson(res, 401, { ok: false, error: 'unauthorized' });
      }
      if (req.method !== 'GET') {
        return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      }

      if (url.pathname === '/') return sendHtml(res, 200, studioHtml());
      if (url.pathname === '/api/definitions') {
        return sendJson(res, 200, { ok: true, definitions: await this.studio.list() });
      }
      if (url.pathname === '/api/stories') {
        return sendJson(res, 200, {
          ok: true,
          stories: await this.studio.stories(url.searchParams.get('definition')),
        });
      }
      if (url.pathname === '/api/render') {
        const result = await this.studio.renderNamed(url.searchParams.get('definition'), query(url));
        return sendJson(res, 200, result.toJSON({ includeContent: true }));
      }
      if (url.pathname === '/api/lint') {
        return sendJson(res, 200, await this.studio.lintNamed(url.searchParams.get('definition'), query(url)));
      }
      if (url.pathname === '/preview') {
        const result = await this.studio.renderNamed(url.searchParams.get('definition'), query(url));
        return sendHtml(res, 200, result.html);
      }
      return sendJson(res, 404, { ok: false, error: 'not_found' });
    } catch (error) {
      this.logger?.error?.('[PaymentStudioServer] request failed', error);
      return sendJson(res, error.status || 500, {
        ok: false,
        error: error.code || error.name,
        message: error.message,
      });
    }
  }
}

function query(url) {
  return {
    story: url.searchParams.get('story') || 'successful',
    locale: url.searchParams.get('locale') || null,
    theme: url.searchParams.get('theme') || null,
    tenant: url.searchParams.get('tenant') || null,
  };
}

function authorized(req, url, token) {
  return secureEqual(
    req.headers['x-rawnode-payment-studio-token'] || url.searchParams.get('token') || '',
    token,
  );
}

function isLoopback(host) {
  return ['127.0.0.1', 'localhost', '::1'].includes(String(host).toLowerCase());
}

function secureHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; frame-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'",
  );
}

function sendJson(res, status, body) {
  const payload = Buffer.from(JSON.stringify(body, null, 2));
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('content-length', payload.length);
  res.end(payload);
}

function sendHtml(res, status, body) {
  const payload = Buffer.from(String(body || ''));
  res.statusCode = status;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('content-length', payload.length);
  res.end(payload);
}

function studioHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RawNode Payment Studio</title>
<style>
body{margin:0;font:14px system-ui;background:#0b1020;color:#e5e7eb}
header{padding:16px 20px;border-bottom:1px solid #26324c}
main{display:grid;grid-template-columns:320px 1fr;height:calc(100vh - 58px)}
aside{padding:16px;border-right:1px solid #26324c;overflow:auto}
section{padding:16px}
select,button{width:100%;padding:10px;margin:0 0 10px;background:#172033;color:#fff;border:1px solid #3b4b69;border-radius:7px}
iframe{width:100%;height:calc(100vh - 100px);border:0;background:#fff;border-radius:10px}
.meta{font-size:12px;color:#9ca3af}
</style>
</head>
<body>
<header><strong>RawNode Payment Studio</strong> <span class="meta">read-only local payment and receipt preview</span></header>
<main>
<aside>
<label>Payment definition</label><select id="definition"></select>
<label>Story</label><select id="story"></select>
<button id="render">Render receipt</button>
<pre id="status" class="meta"></pre>
</aside>
<section><iframe id="preview" sandbox="allow-same-origin"></iframe></section>
</main>
<script>
const q=(s)=>document.querySelector(s);
const token=new URL(location.href).searchParams.get('token')||'';
const api=(p)=>fetch(p+(p.includes('?')?'&':'?')+'token='+encodeURIComponent(token)).then((r)=>r.json());
async function stories(){
  const definition=q('#definition').value;
  const response=await api('/api/stories?definition='+encodeURIComponent(definition));
  const stories=response.stories.length?response.stories:[{story:'successful'}];
  q('#story').replaceChildren(...stories.map((item)=>new Option(String(item.story||'successful'),String(item.story||'successful'))));
}
function render(){
  const definition=q('#definition').value;
  const story=q('#story').value;
  q('#preview').src='/preview?definition='+encodeURIComponent(definition)+'&story='+encodeURIComponent(story)+'&token='+encodeURIComponent(token);
  q('#status').textContent=definition+' · '+story;
}
async function load(){
  const response=await api('/api/definitions');
  q('#definition').replaceChildren(...response.definitions.map((item)=>new Option(String(item.name),String(item.name))));
  await stories();
  render();
}
q('#definition').onchange=stories;
q('#render').onclick=render;
load().catch((error)=>{q('#status').textContent=error.message;});
</script>
</body>
</html>`;
}

export default PaymentStudioServer;
