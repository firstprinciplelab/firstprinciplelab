'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import jwt from '../src/jwt/public.js';
import { JwtServiceProvider, RawJwtManager } from '../src/foundation/providers/JwtServiceProvider.js';

class FakeApp {
  constructor(jwtConfig = {}, extras = {}) {
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.container = this;
    this.instance('app', this);
    this.instance('config', {
      get: (key) => {
        if (key === 'jwt') return jwtConfig;
        return undefined;
      },
    });
    this.instance('events', { async dispatch() {}, emit() {} });
    this.instance('logger', { info() {}, warn() {}, error() {}, debug() {} });
    for (const [key, value] of Object.entries(extras)) this.instance(key, value);
  }
  singleton(key, factory) { this.factories.set(key, factory); return this; }
  bind(key, factory) { this.factories.set(key, factory); return this; }
  instance(key, value) { this.instances.set(key, value); return this; }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return undefined;
    const value = factory();
    this.instances.set(key, value);
    return value;
  }
  has(key) { return this.instances.has(key) || this.factories.has(key); }
  tag(key, name) { const values = this.tags.get(name) || []; if (!values.includes(key)) values.push(key); this.tags.set(name, values); }
}

class MemoryCache {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(String(key)) ?? null; }
  async set(key, value) { this.map.set(String(key), value); return true; }
  async add(key, value) { if (this.map.has(String(key))) return false; this.map.set(String(key), value); return true; }
  health() { return { ready: true, driver: 'memory' }; }
}

function response(status, body, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get(name) { return headers[String(name).toLowerCase()] ?? null; } },
    async text() { return body; },
  };
}

function directConfig(secret, overrides = {}) {
  return {
    profile: 'strict',
    environment: 'test',
    secret,
    signingKey: secret,
    verificationKey: secret,
    sign: { algorithm: 'HS256', algorithms: ['HS256'], expiresIn: '5m' },
    verify: { algorithms: ['HS256'] },
    startup: { warmup: false, failFast: true, failOnDoctorCritical: false, healthCheckOnBoot: true },
    metrics: { enabled: true, historyLimit: 8 },
    audit: { enabled: true, historyLimit: 4, diagnostics: false, emitEvents: false, logEvents: false },
    revocation: { enabled: false },
    middleware: {}, policies: {}, limits: {}, keyCache: { maxItems: 50 },
    ...overrides,
  };
}

test('provider preserves configured facade and legacy signer while exposing raw library and enterprise services', async () => {
  const secret = randomBytes(32);
  const app = new FakeApp(directConfig(secret));
  const provider = new JwtServiceProvider(app);
  await provider.register();

  const configured = app.resolve('jwt');
  const library = app.resolve('jwt.library');
  const manager = app.resolve('jwt.manager');
  assert.notEqual(configured, library);
  assert.equal(library, jwt);
  assert.ok(manager instanceof RawJwtManager);
  assert.equal(typeof app.resolve('jwt.runtime').verifySafe, 'function');
  assert.equal(typeof app.resolve('jwt.health'), 'function');
  assert.equal(typeof app.resolve('jwt.prometheus'), 'function');
  assert.equal(typeof app.resolve('middleware.jwt'), 'function');
  assert.equal(typeof app.jwtProfile, 'function');

  const legacy = app.resolve('jwt.signer');
  const token = await legacy.sign({ sub: 'legacy', jti: 'j-1' });
  assert.equal((await legacy.verify(token)).sub, 'legacy');
  assert.equal(await legacy.verify('not-a-token'), null);
  assert.equal((await app.resolve('jwt.verifier')(token)).sub, 'legacy');
  assert.equal(configured.decode(token).sub, 'legacy');

  const exposed = app.resolve('jwt.config');
  assert.equal(exposed.secret, undefined);
  assert.equal(exposed.signingKey.family, 'hmac');
  assert.ok(app.tags.get('console.command').includes('console.command.jwt:doctor'));

  await provider.boot();
  assert.equal((await app.resolve('jwt.ready')()).closed, false);
  assert.equal((await app.resolve('jwt.health')()).ready, true);
  await provider.teardown();
  assert.equal(app.resolve('jwt.runtime').closed, true);
});

test('bindingMode=library preserves an explicit raw-module jwt binding', async () => {
  const secret = randomBytes(32);
  const app = new FakeApp(directConfig(secret, { bindingMode: 'library' }));
  const provider = new JwtServiceProvider(app);
  await provider.register();
  assert.equal(app.resolve('jwt'), jwt);
  const token = await app.resolve('jwt.signer').sign({ sub: 'configured' });
  assert.equal((await app.resolve('jwt.verifier')(token)).sub, 'configured');
  await provider.teardown();
});

test('provider hydrates bounded key files before runtime resolution', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-jwt-provider-'));
  try {
    const secret = randomBytes(32);
    const secretPath = path.join(directory, 'jwt.secret');
    await writeFile(secretPath, secret.toString('base64'), { mode: 0o600 });
    const app = new FakeApp({
      profile: 'strict', environment: 'test', secretFile: secretPath, secretEncoding: 'base64',
      sign: { algorithm: 'HS256', algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] },
      startup: { warmup: false, failFast: true }, metrics: { enabled: false },
      audit: { enabled: false }, revocation: { enabled: false }, limits: {}, middleware: {}, policies: {},
    });
    const provider = new JwtServiceProvider(app);
    const registration = provider.register();
    assert.ok(registration instanceof Promise);
    await registration;
    const token = await app.resolve('jwt.sign')({ sub: 'file-key' });
    assert.equal((await app.resolve('jwt.verify')(token)).sub, 'file-key');
    assert.equal(app.resolve('jwt.config').keyFiles.secret, 'jwt.secret');
    await provider.teardown();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('provider composes cache-backed revocation and fail-closed verification', async () => {
  const secret = randomBytes(32);
  const cache = new MemoryCache();
  const app = new FakeApp(directConfig(secret, {
    revocation: { enabled: true, failClosed: true, cacheBinding: 'cache', prefix: 'test:jwt:' },
  }), { cache });
  const provider = new JwtServiceProvider(app);
  await provider.register();
  await provider.boot();

  const token = await app.resolve('jwt.sign')({ sub: 'revoked', jti: 'rev-1' }, { expiresIn: '5m' });
  assert.equal((await app.resolve('jwt.verify')(token)).sub, 'revoked');
  assert.equal(await app.resolve('jwt').revoke(token), true);
  assert.equal(await app.resolve('jwt').isRevoked(token), true);
  await assert.rejects(() => app.resolve('jwt.verify')(token), (error) => error.code === 'token_revoked');
  await provider.teardown();
});

test('verify-only remote JWKS deployment can disable the signing readiness requirement', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const kid = 'remote-2026';
  const fetch = async () => response(200, JSON.stringify({ keys: [{ ...jwk, kid, alg: 'RS256', use: 'sig', key_ops: ['verify'] }] }), {
    'content-type': 'application/json',
    'cache-control': 'max-age=60',
  });
  const app = new FakeApp({
    profile: 'strict', environment: 'test',
    sign: { algorithm: 'RS256', algorithms: ['RS256'] },
    verify: { algorithms: ['RS256'], issuer: 'issuer', audience: 'api' },
    jwks: {
      enabled: true, uri: 'https://keys.example.test/jwks', fetch,
      allowPrivateNetworks: true, backgroundRefresh: false,
    },
    startup: {
      warmup: true, warmupFailFast: true, failFast: true,
      requireSigningKey: false, requireVerificationKey: true,
      failOnDoctorCritical: true, healthCheckOnBoot: true,
    },
    metrics: { enabled: true }, audit: { enabled: false }, revocation: { enabled: false },
    limits: {}, middleware: {}, policies: {},
  });
  const provider = new JwtServiceProvider(app);
  await provider.register();
  await provider.boot();

  const token = await jwt.sign({ sub: 'remote', iss: 'issuer', aud: 'api' }, privateKey, {
    alg: 'RS256', algorithms: ['RS256'], keyid: kid,
  });
  assert.equal((await app.resolve('jwt.verify')(token)).sub, 'remote');
  assert.equal((await app.resolve('jwt.health')()).ready, true);
  assert.equal(app.resolve('jwt.diagnose')().ok, true);
  await provider.teardown();
});


test('unsafe production posture fails closed by default but remains overrideable', async () => {
  const app = new FakeApp({
    profile: 'v1', environment: 'production', secret: 'change_me_to_a_long_random_jwt_secret',
    signingKey: 'change_me_to_a_long_random_jwt_secret', verificationKey: 'change_me_to_a_long_random_jwt_secret',
    sign: { algorithm: 'HS256', algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] },
    startup: { warmup: false }, metrics: { enabled: false }, audit: { enabled: false },
    revocation: { enabled: false }, limits: {}, middleware: {}, policies: {},
  });
  const provider = new JwtServiceProvider(app);
  await provider.register();
  await assert.rejects(() => provider.boot(), /doctor found critical/i);
  await provider.teardown();
});


test('mounted asymmetric key files override compatibility aliases to APP_KEY-style secrets', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-jwt-provider-rsa-'));
  try {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const privatePath = path.join(directory, 'private.pem');
    const publicPath = path.join(directory, 'public.pem');
    await writeFile(privatePath, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
    await writeFile(publicPath, publicKey.export({ format: 'pem', type: 'spki' }), { mode: 0o644 });
    const fallback = 'a-compatibility-app-key-that-must-not-win';
    const app = new FakeApp({
      profile: 'strict', environment: 'test',
      secret: fallback, signingKey: fallback, verificationKey: fallback,
      privateKeyPath: privatePath, publicKeyPath: publicPath,
      sign: { algorithm: 'RS256', algorithms: ['RS256'] }, verify: { algorithms: ['RS256'] },
      startup: { warmup: false, failFast: true }, metrics: { enabled: false }, audit: { enabled: false },
      revocation: { enabled: false }, limits: {}, middleware: {}, policies: {},
    });
    const provider = new JwtServiceProvider(app);
    await provider.register();
    const token = await app.resolve('jwt.sign')({ sub: 'rsa-file' });
    assert.equal((await app.resolve('jwt.verify')(token)).sub, 'rsa-file');
    assert.notEqual(app.resolve('jwt.config').signingKey.family, 'hmac');
    assert.notEqual(app.resolve('jwt.config').verificationKey.family, 'hmac');
    await provider.teardown();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test('production rejects broadly readable secret files by default', async () => {
  if (process.platform === 'win32') return;
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-jwt-provider-perms-'));
  try {
    const secretPath = path.join(directory, 'jwt.secret');
    await writeFile(secretPath, randomBytes(32).toString('base64'), { mode: 0o644 });
    const app = new FakeApp({
      profile: 'production', environment: 'production', secretFile: secretPath, secretEncoding: 'base64',
      sign: { algorithm: 'HS256', algorithms: ['HS256'] }, verify: { algorithms: ['HS256'], issuer: 'issuer', audience: 'api' },
      startup: { warmup: false }, metrics: { enabled: false }, audit: { enabled: false },
      revocation: { enabled: false }, limits: {}, middleware: {}, policies: {},
    });
    const provider = new JwtServiceProvider(app);
    await assert.rejects(() => provider.register(), (error) => error.code === 'jwt_key_file_permissions');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('legacy JWT_ALGORITHMS and key-path aliases remain supported without weakening operation-specific overrides', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-jwt-provider-env-alias-'));
  const previous = {
    JWT_ALGORITHMS: process.env.JWT_ALGORITHMS,
    JWT_SECRET_PATH: process.env.JWT_SECRET_PATH,
    JWT_SECRET_ENCODING: process.env.JWT_SECRET_ENCODING,
    JWT_ALGORITHM: process.env.JWT_ALGORITHM,
  };
  try {
    const secretPath = path.join(directory, 'jwt.secret');
    await writeFile(secretPath, randomBytes(64).toString('base64'), { mode: 0o600 });
    process.env.JWT_ALGORITHMS = 'HS512';
    process.env.JWT_SECRET_PATH = secretPath;
    process.env.JWT_SECRET_ENCODING = 'base64';
    delete process.env.JWT_ALGORITHM;

    const app = new FakeApp({
      profile: 'strict', environment: 'test',
      startup: { warmup: false, failFast: true },
      metrics: { enabled: false }, audit: { enabled: false },
      revocation: { enabled: false }, limits: {}, middleware: {}, policies: {},
    });
    const provider = new JwtServiceProvider(app);
    await provider.register();
    const config = app.resolve('jwt.config');
    assert.equal(config.sign.algorithm, 'HS512');
    assert.deepEqual(config.sign.algorithms, ['HS512']);
    assert.deepEqual(config.verify.algorithms, ['HS512']);
    const token = await app.resolve('jwt.sign')({ sub: 'env-alias' });
    assert.equal((await app.resolve('jwt.verify')(token)).sub, 'env-alias');
    await provider.teardown();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test('a configured but incompatible cache binding fails loudly instead of silently disabling revocation', async () => {
  const secret = randomBytes(32);
  const app = new FakeApp(directConfig(secret, {
    revocation: {
      enabled: true,
      failClosed: true,
      localFallback: false,
      cacheBinding: 'broken-cache',
    },
  }), { 'broken-cache': { get() {} } });
  const provider = new JwtServiceProvider(app);
  await provider.register();
  assert.throws(
    () => app.resolve('jwt.revocation'),
    (error) => error?.code === 'jwt_configuration_error' && /does not expose get\(\)\/set\(\)/i.test(error.message),
  );
  await provider.teardown();
});