'use strict';

import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { URL } from 'node:url';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

/** Explicitly-started, loopback-only HTTP surface for Identity Studio. */
export class IdentityStudioServer {
  constructor(options = {}) {
    this.manager = options.manager;
    if (!this.manager) throw new TypeError('IdentityStudioServer requires a manager.');
    this.host = String(options.host || '127.0.0.1');
    this.port = Number(options.port || 0);
    this.token = String(options.token || randomBytes(32).toString('base64url'));
    this.maxBodyBytes = Math.max(1024, Number(options.maxBodyBytes || 64 * 1024));
    this.server = null;
  }

  authorized(request) {
    const value = String(request.headers.authorization || '');
    const token = value.startsWith('Bearer ') ? value.slice(7) : '';
    if (!token || Buffer.byteLength(token) !== Buffer.byteLength(this.token)) return false;
    return timingSafeEqual(Buffer.from(token), Buffer.from(this.token));
  }

  async handle(request, response) {
    if (!this.authorized(request)) return send(response, 401, { ok: false, error: { code: 'AUTH_STUDIO_UNAUTHORIZED', message: 'Unauthorized.' } });
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    try {
      if (request.method === 'GET' && url.pathname === '/api/doctor') return send(response, 200, await this.manager.doctor());
      if (request.method === 'GET' && url.pathname === '/api/snapshot') return send(response, 200, await this.manager.snapshot());
      if (request.method === 'GET' && url.pathname === '/api/keys') return send(response, 200, { keys: this.manager.keys() });
      if (request.method === 'GET' && url.pathname === '/api/policies') return send(response, 200, this.manager.policies());
      if (request.method === 'POST' && url.pathname === '/api/keys/rotate') {
        const body = await readJson(request, this.maxBodyBytes);
        return send(response, 200, await this.manager.rotateKey(body.purpose, body));
      }
      if (request.method === 'POST' && url.pathname === '/api/sessions/revoke') {
        const body = await readJson(request, this.maxBodyBytes);
        return send(response, 200, { ok: await this.manager.revokeSession(body.sessionId, body) });
      }
      if (request.method === 'POST' && url.pathname === '/api/tokens/revoke') {
        const body = await readJson(request, this.maxBodyBytes);
        return send(response, 200, { ok: await this.manager.revokeToken(body.tokenId, body) });
      }
      return send(response, 404, { ok: false, error: { code: 'AUTH_STUDIO_NOT_FOUND', message: 'Not found.' } });
    } catch (error) {
      return send(response, Number(error?.status || error?.statusCode || 500), { ok: false, error: { code: error?.code || 'AUTH_STUDIO_ERROR', message: error?.message || String(error) } });
    }
  }

  async start(options = {}) {
    if (this.server) return this.address();
    if (!LOOPBACK.has(this.host) && options.allowRemote !== true) throw Object.assign(new Error('Remote Identity Studio binding is disabled.'), { code: 'AUTH_STUDIO_REMOTE_DISABLED' });
    options.assertTransportStartAllowed?.();
    this.server = http.createServer((request, response) => void this.handle(request, response));
    await new Promise((resolve, reject) => {
      const server = this.server;
      server.once('error', reject);
      server.listen(this.port, this.host, () => { server.off('error', reject); resolve(); });
    });
    options.signal?.addEventListener?.('abort', () => void this.close(), { once: true });
    return this.address();
  }

  address() {
    const address = this.server?.address();
    const host = typeof address === 'object' && address ? address.address : this.host;
    const port = typeof address === 'object' && address ? address.port : this.port;
    return Object.freeze({ host, port, token: this.token, url: `http://${host.includes(':') ? `[${host}]` : host}:${port}/api/snapshot` });
  }

  async close() {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(resolve));
  }
}

async function readJson(request, maximum) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximum) throw Object.assign(new Error('Request body is too large.'), { code: 'AUTH_STUDIO_BODY_TOO_LARGE', status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (cause) { throw Object.assign(new Error('Request body must be valid JSON.'), { code: 'AUTH_STUDIO_JSON_INVALID', status: 400, cause }); }
}
function send(response, status, payload) {
  const body = Buffer.from(JSON.stringify(payload, null, 2));
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store, max-age=0',
    pragma: 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  });
  response.end(body);
}
export default IdentityStudioServer;
