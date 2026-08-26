'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('CORS supports exact, RegExp, wildcard and asynchronous origin policies', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rawnodeHttp.security.cors({
    origin: [/^https:\/\/app\d+\.example\.com$/, '*.trusted.test', async (origin) => origin === 'https://async.example'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-Token'],
  }));
  app.get('/data', (_req, res) => res.json({ ok: true }));
  const runtime = await startApp(app);
  try {
    for (const origin of ['https://app42.example.com', 'https://one.trusted.test', 'https://async.example']) {
      const response = await runtime.request({ path: '/data', headers: { origin } });
      assert.equal(response.status, 200, origin);
      assert.equal(response.headers['access-control-allow-origin'], origin);
      assert.equal(response.headers['access-control-allow-credentials'], 'true');
      assert.match(response.headers.vary, /Origin/);
    }

    const preflight = await runtime.request({
      method: 'OPTIONS',
      path: '/data',
      headers: {
        origin: 'https://app7.example.com',
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'X-Token',
      },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers['access-control-allow-methods'], /GET/);
    assert.match(preflight.headers['access-control-allow-headers'], /X-Token/i);
  } finally { await runtime.close(); }
});

test('host policy, request limits and rate limiting return structured errors', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rawnodeHttp.security.hostPolicy({ allowed: ['api.example.test'] }));
  app.use(rawnodeHttp.security.requestLimits({ maxUrlBytes: 64, maxHeaders: 20 }));
  app.use(rawnodeHttp.security.rateLimit({ max: 1, window: '1m', keyGenerator: () => 'test-client' }));
  app.get('/', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    const first = await runtime.request({ path: '/', headers: { host: 'api.example.test' } });
    assert.equal(first.status, 200);
    const limited = await runtime.request({ path: '/', headers: { host: 'api.example.test', accept: 'application/json' } });
    assert.equal(limited.status, 429);
    assert.ok(limited.headers['retry-after']);

    const denied = await runtime.request({ path: '/', headers: { host: 'evil.example.test', accept: 'application/json' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.json().code, 'HOST_NOT_ALLOWED');
  } finally { await runtime.close(); }
});
