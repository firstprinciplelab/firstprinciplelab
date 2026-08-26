'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp, {
  compileTrustProxy,
  cors,
  hostPolicy,
  MemoryRateLimitStore,
  rateLimit,
  requestLimits,
  secureHeaders,
  trustedProxy,
} from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('secure headers provide safe defaults, optional HSTS/CSP and never overwrite application headers', async () => {
  const app = rawnodeHttp();
  app.use(secureHeaders({
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    contentSecurityPolicy: { "default-src": ["'self'"], "object-src": ["'none'"] },
  }));
  app.get('/', (_req, res) => res.set('X-Frame-Options', 'DENY').send('ok'));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request();
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.equal(response.headers['x-frame-options'], 'DENY');
    assert.equal(response.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.equal(response.headers['cross-origin-opener-policy'], 'same-origin');
    assert.match(response.headers['permissions-policy'], /camera=\(\)/);
    assert.equal(response.headers['strict-transport-security'], 'max-age=31536000; includeSubDomains; preload');
    assert.equal(response.headers['content-security-policy'], "default-src 'self'; object-src 'none'");
    assert.equal(response.headers['x-powered-by'], undefined);
  } finally { await runtime.close(); }
});

test('CORS supports exact, wildcard and async origins with correct preflight validation and Vary headers', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(cors({
    origin: ['https://app.example.com', '*.trusted.example', async (origin) => origin === 'https://async.example'],
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-Token'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 900,
    reject: true,
  }));
  app.get('/data', (_req, res) => res.json({ ok: true }));
  const runtime = await startApp(app);
  try {
    for (const origin of ['https://app.example.com', 'https://sub.trusted.example', 'https://async.example']) {
      const response = await runtime.request({ path: '/data', headers: { origin } });
      assert.equal(response.status, 200);
      assert.equal(response.headers['access-control-allow-origin'], origin);
      assert.equal(response.headers['access-control-allow-credentials'], 'true');
      assert.equal(response.headers['access-control-expose-headers'], 'X-Request-Id');
      assert.match(response.headers.vary, /Origin/);
    }

    const preflight = await runtime.request({
      method: 'OPTIONS',
      path: '/data',
      headers: {
        origin: 'https://app.example.com',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'Content-Type, X-Token',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.body, '');
    assert.match(preflight.headers['access-control-allow-methods'], /POST/);
    assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type, X-Token');
    assert.equal(preflight.headers['access-control-max-age'], '900');
    assert.match(preflight.headers.vary, /Access-Control-Request-Method/i);
    assert.match(preflight.headers.vary, /Access-Control-Request-Headers/i);

    const deniedOrigin = await runtime.request({ path: '/data', headers: { origin: 'https://evil.example', accept: 'application/json' } });
    assert.equal(deniedOrigin.status, 403);
    assert.equal(deniedOrigin.json().code, 'CORS_ORIGIN_DENIED');

    const deniedMethod = await runtime.request({
      method: 'OPTIONS',
      path: '/data',
      headers: { origin: 'https://app.example.com', 'access-control-request-method': 'DELETE', accept: 'application/json' },
    });
    assert.equal(deniedMethod.status, 403);
    assert.equal(deniedMethod.json().code, 'CORS_METHOD_DENIED');

    const deniedHeader = await runtime.request({
      method: 'OPTIONS',
      path: '/data',
      headers: {
        origin: 'https://app.example.com',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'X-Forbidden',
        accept: 'application/json',
      },
    });
    assert.equal(deniedHeader.status, 403);
    assert.equal(deniedHeader.json().code, 'CORS_HEADER_DENIED');
  } finally { await runtime.close(); }
});

test('host policy enforces exact, wildcard, regular-expression and functional rules', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(hostPolicy({ allowed: ['api.example.com', '*.tenant.example', /^service\d+\.internal$/, (host) => host === 'function.test'] }));
  app.get('/', (req, res) => res.send(req.hostname));
  const runtime = await startApp(app);
  try {
    for (const host of ['api.example.com', 'acme.tenant.example', 'service12.internal', 'function.test']) {
      const response = await runtime.request({ headers: { host } });
      assert.equal(response.status, 200, host);
    }
    const bareWildcard = await runtime.request({ headers: { host: 'tenant.example', accept: 'application/json' } });
    assert.equal(bareWildcard.status, 403);
    const denied = await runtime.request({ headers: { host: 'evil.example', accept: 'application/json' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.json().code, 'HOST_NOT_ALLOWED');

    const missing = await runtime.raw('GET / HTTP/1.0\r\nConnection: close\r\nAccept: application/json\r\n\r\n');
    assert.match(missing, /^HTTP\/1\.1 400 /);
  } finally { await runtime.close(); }
});

test('request limits reject oversized targets, excessive segments, headers and declared bodies with typed status codes', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(requestLimits({ maxUrlBytes: 24, maxPathSegments: 3, maxHeaders: 4, maxHeaderBytes: 100, maxContentLength: 5 }));
  app.all('*', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    const url = await runtime.request({ path: '/this-target-is-far-too-long', headers: { accept: 'application/json' } });
    assert.equal(url.status, 414);
    assert.equal(url.json().code, 'URI_TOO_LONG');

    const segments = await runtime.request({ path: '/a/b/c/d', headers: { accept: 'application/json' } });
    assert.equal(segments.status, 400);
    assert.equal(segments.json().code, 'PATH_SEGMENT_LIMIT');

    const count = await runtime.request({ headers: { a: '1', b: '2', c: '3', d: '4', accept: 'application/json' } });
    assert.equal(count.status, 431);
    assert.equal(count.json().code, 'HEADER_COUNT_LIMIT');

    const bytes = await runtime.request({ headers: { 'x-large': 'x'.repeat(120), accept: 'application/json' } });
    assert.equal(bytes.status, 431);
    assert.equal(bytes.json().code, 'HEADER_BYTES_LIMIT');

    const body = await runtime.request({ method: 'POST', headers: { 'content-length': '10', accept: 'application/json' }, body: '0123456789' });
    assert.equal(body.status, 413);
    assert.equal(body.json().code, 'HTTP_PAYLOAD_TOO_LARGE');
  } finally { await runtime.close(); }
});

test('memory rate limiting emits standard headers, Retry-After, skip behavior and bounded store state', async () => {
  const store = new MemoryRateLimitStore({ maxEntries: 2 });
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rateLimit({
    max: 2,
    window: '1s',
    store,
    keyGenerator: (req) => req.get('x-client') || req.ip,
    skip: (req) => req.get('x-skip') === 'yes',
  }));
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    const one = await runtime.request({ headers: { 'x-client': 'a' } });
    const two = await runtime.request({ headers: { 'x-client': 'a' } });
    const three = await runtime.request({ headers: { 'x-client': 'a', accept: 'application/json' } });
    assert.equal(one.headers['ratelimit-limit'], '2');
    assert.equal(one.headers['ratelimit-remaining'], '1');
    assert.equal(two.headers['ratelimit-remaining'], '0');
    assert.equal(three.status, 429);
    assert.ok(Number(three.headers['retry-after']) >= 0);
    assert.equal(three.json().code, 'HTTP_TOO_MANY_REQUESTS');

    const skipped = await runtime.request({ headers: { 'x-client': 'a', 'x-skip': 'yes' } });
    assert.equal(skipped.status, 200);
    assert.equal(skipped.headers['ratelimit-limit'], undefined);

    await runtime.request({ headers: { 'x-client': 'b' } });
    await runtime.request({ headers: { 'x-client': 'c' } });
    assert.ok(store.entries.size <= 2);
  } finally {
    await runtime.close();
    await store.close();
  }
});

test('trusted proxy compiler supports CIDR, presets, hop counts and middleware-derived request values', async () => {
  const privateTrust = compileTrustProxy(['loopback', '10.0.0.0/8', '2001:db8::/32']);
  assert.equal(privateTrust('127.0.0.1'), true);
  assert.equal(privateTrust('10.4.5.6'), true);
  assert.equal(privateTrust('11.4.5.6'), false);
  assert.equal(privateTrust('2001:db8::1'), true);
  assert.equal(privateTrust('2001:db9::1'), false);
  const hops = compileTrustProxy(2);
  assert.equal(hops('203.0.113.1', 0), true);
  assert.equal(hops('203.0.113.1', 1), true);
  assert.equal(hops('203.0.113.1', 2), false);

  const app = rawnodeHttp();
  app.use(trustedProxy({ trust: 'loopback' }));
  app.get('/', (req, res) => res.json({ ip: req.ip, ips: req.ips, protocol: req.protocol, hostname: req.hostname }));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ headers: {
      'x-forwarded-for': '198.51.100.10, 10.0.0.2',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'api.example.com:443',
    } });
    assert.deepEqual(response.json(), {
      ip: '198.51.100.10',
      ips: ['198.51.100.10', '10.0.0.2', '127.0.0.1'],
      protocol: 'https',
      hostname: 'api.example.com',
    });
  } finally { await runtime.close(); }
});
