'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import jwt, { sign, verify, JwtRuntime, KeyRing } from '../src/jwt/public.js';
import { authenticate } from '../src/jwt/middleware/auth.js';
import { JwtDoctor } from '../src/jwt/diagnostics/JwtDoctor.js';
import { JwtServiceProvider } from '../src/foundation/providers/JwtServiceProvider.js';
import { MemoryCache } from './helpers.js';

class FakeApp {
  constructor(config = {}) {
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.instance('app', this);
    this.instance('config', { get: (key) => key === 'jwt' ? config.jwt : undefined });
    this.instance('events', { dispatch() {}, emit() {} });
    this.instance('logger', { info() {}, warn() {}, error() {} });
    this.container = this;
  }
  singleton(key, factory) { this.factories.set(key, factory); }
  bind(key, factory) { this.factories.set(key, factory); }
  instance(key, value) { this.instances.set(key, value); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.factories.has(key)) return undefined;
    const value = this.factories.get(key)();
    this.instances.set(key, value);
    return value;
  }
  tag(keys, name) { this.tags.set(name, [...keys]); }
}

function mockResponse() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return value; },
  };
}

test('public standalone facade retains direct API and enterprise additions', async () => {
  const key = randomBytes(32);
  const token = await jwt.sign({ sub: 'u' }, key, { alg: 'HS256' });
  assert.equal((await jwt.verify(token, key, { algorithms: ['HS256'] })).sub, 'u');
  assert.equal(typeof jwt.createRuntime, 'function');
  assert.equal(typeof jwt.jwe.encrypt, 'function');
  assert.equal(typeof jwt.diagnose, 'function');
});

test('external signer contract signs without exposing private material to the runtime', async () => {
  const key = randomBytes(32);
  const token = await sign({ sub: 'external' }, null, {
    alg: 'HS256', algorithms: ['HS256'],
    externalSigner: async ({ signingInput, alg, keyId }) => {
      assert.equal(alg, 'HS256');
      assert.equal(keyId, 'hsm-1');
      return createHmac('sha256', key).update(signingInput).digest();
    },
    keyid: 'hsm-1',
  });
  assert.equal((await verify(token, key, { algorithms: ['HS256'] })).sub, 'external');
});

test('runtime-backed middleware attaches verified metadata and rejects invalid presented credentials', async () => {
  const key = randomBytes(32);
  const runtime = new JwtRuntime({ compatibility: 'production', key, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } });
  const token = await runtime.sign({ sub: 'u' }, { alg: 'HS256' });
  const middleware = authenticate({ runtime, credentialsRequired: false, compatibility: 'production' });
  const req = { method: 'GET', headers: { authorization: `Bearer ${token}` } };
  const res = mockResponse();
  let called = false;
  await middleware(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.sub, 'u');
  assert.equal(req.auth.algorithm, 'HS256');

  const badReq = { method: 'GET', headers: { authorization: 'Bearer not-a-jwt' } };
  const badRes = mockResponse();
  await middleware(badReq, badRes, () => assert.fail('invalid credential must not be ignored'));
  assert.equal(badRes.statusCode, 401);
});

test('revocation persistence is awaited before success is returned', async () => {
  let persisted = false;
  const cache = {
    async set() { await new Promise((resolve) => setTimeout(resolve, 15)); persisted = true; return true; },
    async get() { return null; },
  };
  const { RevocationManager } = await import('../src/jwt/revocation/RevocationManager.js');
  const manager = new RevocationManager({ cache });
  const result = await manager.revoke({ payload: { jti: 'j', exp: 1000 }, header: { typ: 'JWT' } }, { now: 900 });
  assert.equal(result, true);
  assert.equal(persisted, true);
  assert.equal(manager.snapshot().metrics.writes, 1);
});

test('KeyRing publishes public-only JWKS with an ETag', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const ring = new KeyRing([{ id: 'rsa-1', material: privateKey, algorithms: ['RS256'], status: 'primary' }]);
  const published = await ring.publishJwks({ failFast: true });
  assert.equal(published.jwks.keys.length, 1);
  assert.equal(published.jwks.keys[0].kid, 'rsa-1');
  assert.equal('d' in published.jwks.keys[0], false);
  assert.match(published.etag, /^"[A-Za-z0-9_-]+"$/);
});

test('JwtDoctor identifies unsafe production posture and accepts hardened posture', () => {
  const weak = new JwtRuntime({ compatibility: 'v1', key: 'secret', sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] }, metrics: false, audit: { historyLimit: 0 } });
  const weakReport = new JwtDoctor({ runtime: weak, config: { sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } }, environment: 'production' }).run();
  assert.equal(weakReport.ok, false);
  assert.ok(weakReport.findings.some((finding) => finding.code === 'legacy_profile_in_production'));

  const key = randomBytes(32);
  const strong = new JwtRuntime({ compatibility: 'production', key, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'], issuer: 'issuer', audience: 'api' }, metrics: false, audit: { historyLimit: 0 } });
  const strongReport = new JwtDoctor({ runtime: strong, config: { profile: 'production', secret: key, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'], issuer: 'issuer', audience: 'api' } }, environment: 'production' }).run();
  assert.equal(strongReport.ok, true);
});

test('JwtServiceProvider preserves legacy bindings while exposing strict runtime services', async () => {
  const secret = randomBytes(32);
  const app = new FakeApp({ jwt: {
    profile: 'strict', environment: 'test', secret, signingKey: secret, verificationKey: secret,
    sign: { algorithm: 'HS256', algorithms: ['HS256'], expiresIn: '5m' },
    verify: { algorithms: ['HS256'] },
    startup: { warmup: false, failFast: false, failOnDoctorCritical: false },
    metrics: { enabled: true }, audit: { historyLimit: 4, diagnostics: false },
    revocation: { enabled: false }, keyCache: { maxItems: 50 }, middleware: {}, policies: {}, limits: {},
  } });
  const provider = new JwtServiceProvider(app);
  provider.register();
  const runtime = app.resolve('jwt.runtime');
  const legacy = app.resolve('jwt.signer');
  const token = await legacy.sign({ sub: 'legacy' });
  assert.equal((await legacy.verify(token)).sub, 'legacy');
  assert.equal(await legacy.verify('bad'), null);
  assert.equal((await app.resolve('jwt.verifier')(token)).sub, 'legacy');
  assert.equal(app.resolve('jwt'), jwt);
  assert.ok(app.tags.get('console.command').includes('console.command.jwt:doctor'));
  await provider.boot();
  await provider.tearDown();
  assert.equal(runtime.closed, true);
});

test('refresh-token reuse detection is atomic when cache supports add', async () => {
  const cache = new MemoryCache();
  cache.add = async function add(key, value, ttl) {
    if (this.map.has(key)) return false;
    await this.set(key, value, ttl);
    return true;
  };
  const { RevocationManager } = await import('../src/jwt/revocation/RevocationManager.js');
  const manager = new RevocationManager({ cache, failClosed: true });
  const payload = { jti: 'refresh-1', sub: 'u', iss: 'issuer', exp: Math.floor(Date.now() / 1000) + 60 };
  assert.equal(await manager.consumeRefreshToken(payload), true);
  await assert.rejects(() => manager.consumeRefreshToken(payload), (error) => error.code === 'refresh_token_reuse');
});
