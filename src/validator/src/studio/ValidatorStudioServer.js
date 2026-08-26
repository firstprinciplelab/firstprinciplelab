'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { byteLength, safeError } = require('../platform/support');

function secureHeaders() {
  return {
    'cache-control': 'no-store, max-age=0',
    pragma: 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  };
}
function respond(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload, null, 2));
  res.writeHead(status, { ...secureHeaders(), 'content-type': 'application/json; charset=utf-8', 'content-length': body.byteLength });
  res.end(body);
}
function safeEqual(left, right) {
  const a = Buffer.from(String(left || '')); const b = Buffer.from(String(right || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}
async function readJson(req, maxBytes) {
  const chunks = []; let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw Object.assign(new Error(`Studio request body exceeds ${maxBytes} bytes.`), { code: 'VALIDATOR_STUDIO_BODY_LIMIT', status: 413 });
    chunks.push(chunk);
  }
  if (!bytes) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (error) { throw Object.assign(new Error('Studio request body is not valid JSON.'), { code: 'VALIDATOR_STUDIO_JSON_INVALID', status: 400, cause: error }); }
}

class ValidatorStudioServer {
  constructor(options = {}) {
    if (!options.studio) throw new TypeError('ValidatorStudioServer requires a ValidatorStudioManager.');
    this.studio = options.studio;
    this.host = String(options.host || '127.0.0.1');
    this.port = Number(options.port) || 0;
    this.token = String(options.token || crypto.randomBytes(32).toString('base64url'));
    this.maxBodyBytes = Math.max(1024, Number(options.maxBodyBytes || 2 * 1024 * 1024));
    this.requestTimeoutMs = Math.max(100, Number(options.requestTimeoutMs || 15_000));
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent || 32));
    this.active = 0;
    this.server = null;
    this.stats = { requests: 0, rejected: 0, errors: 0, activeHighWater: 0 };
  }

  authorized(req) {
    const header = String(req.headers.authorization || '');
    const supplied = header.startsWith('Bearer ') ? header.slice(7) : String(req.headers['x-rawnode-studio-token'] || '');
    return safeEqual(supplied, this.token);
  }

  async handle(req, res) {
    this.stats.requests++;
    if (!this.authorized(req)) { this.stats.rejected++; return respond(res, 401, { ok: false, error: { code: 'VALIDATOR_STUDIO_UNAUTHORIZED', message: 'Unauthorized.' } }); }
    if (this.active >= this.maxConcurrent) { this.stats.rejected++; return respond(res, 429, { ok: false, error: { code: 'VALIDATOR_STUDIO_CONCURRENCY_LIMIT', message: 'Studio is busy.' } }); }
    this.active++; this.stats.activeHighWater = Math.max(this.stats.activeHighWater, this.active);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(Object.assign(new Error('Studio request timed out.'), { code: 'VALIDATOR_STUDIO_TIMEOUT' })), this.requestTimeoutMs);
    timer.unref?.();
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const method = String(req.method || 'GET').toUpperCase();
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (method === 'GET' && url.pathname === '/api/doctor') return respond(res, 200, await this.studio.doctor({ signal: controller.signal }));
      if (method === 'GET' && url.pathname === '/api/snapshot') return respond(res, 200, this.studio.snapshot());
      if (method === 'GET' && url.pathname === '/api/schemas') return respond(res, 200, { ok: true, schemas: this.studio.schemas() });
      if (method === 'GET' && url.pathname === '/api/stories') return respond(res, 200, { ok: true, stories: this.studio.stories() });
      if (method === 'GET' && url.pathname === '/api/manifest') return respond(res, 200, this.studio.buildManifest({ target: url.searchParams.get('target') || 'browser' }));
      if (method === 'GET' && parts[0] === 'api' && parts[1] === 'schemas' && parts[2]) return respond(res, 200, await this.studio.describe(parts[2]));
      if (method === 'GET' && parts[0] === 'api' && parts[1] === 'manifest' && parts[2]) return respond(res, 200, this.studio.buildManifest({ id: parts[2], target: url.searchParams.get('target') || 'browser' }));
      if (method === 'POST' && parts[0] === 'api' && ['validate', 'analyze', 'parity', 'trace'].includes(parts[1]) && parts[2]) {
        const body = await readJson(req, this.maxBodyBytes);
        const options = { ...(body.options || {}), signal: controller.signal };
        if (parts[1] === 'validate') return respond(res, 200, await this.studio.validate(parts[2], body.data || {}, body.context || {}, options));
        if (parts[1] === 'analyze') return respond(res, 200, await this.studio.analyze(parts[2], options));
        if (parts[1] === 'parity') return respond(res, 200, await this.studio.parity(parts[2], body.data || {}, body.context || {}, options));
        if (parts[1] === 'trace') return respond(res, 200, await this.studio.trace(parts[2], body.data || {}, body.context || {}, options));
      }
      return respond(res, 404, { ok: false, error: { code: 'VALIDATOR_STUDIO_NOT_FOUND', message: 'Not found.' } });
    } catch (error) {
      this.stats.errors++;
      return respond(res, Number.isInteger(error?.status) ? error.status : 500, { ok: false, error: safeError(error) });
    } finally {
      clearTimeout(timer); this.active--;
    }
  }

  async start(options = {}) {
    if (this.server) return this.address();
    if (!['127.0.0.1', '::1', 'localhost'].includes(this.host) && options.allowRemote !== true) {
      throw Object.assign(new Error('Remote Validator Studio binding is disabled.'), { code: 'VALIDATOR_STUDIO_REMOTE_BINDING_DISABLED' });
    }
    options.assertTransportStartAllowed?.();
    this.server = http.createServer((req, res) => void this.handle(req, res));
    this.server.requestTimeout = this.requestTimeoutMs;
    this.server.headersTimeout = Math.min(60_000, this.requestTimeoutMs + 5_000);
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(this.port, this.host, resolve); });
    options.signal?.addEventListener?.('abort', () => void this.close(), { once: true });
    return this.address();
  }
  address() {
    const value = this.server?.address();
    const host = typeof value === 'object' && value ? value.address : this.host;
    const port = typeof value === 'object' && value ? value.port : this.port;
    return { host, port, token: this.token, url: `http://${host.includes(':') ? `[${host}]` : host}:${port}/api/doctor`, maxBodyBytes: this.maxBodyBytes };
  }
  snapshot() { return { running: Boolean(this.server), address: this.server ? { ...this.address(), token: '[redacted]' } : null, maxConcurrent: this.maxConcurrent, maxBodyBytes: this.maxBodyBytes, active: this.active, stats: { ...this.stats } }; }
  async close() { if (!this.server) return; const server = this.server; this.server = null; await new Promise((resolve) => server.close(resolve)); }
}

module.exports = { ValidatorStudioServer, readJson, secureHeaders };
