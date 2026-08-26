'use strict';

import { AuthManager } from '../../index.js';
import { MemoryAuthSession, createAuthTestRequest } from '../../testing/index.js';

export function createFakeHashDelegate(options = {}) {
  const calls = { hash: 0, verify: 0, needsRehash: 0 };
  const delegate = {
    calls,
    async hash(value) { calls.hash++; return `fake$${String(value)}`; },
    async make(value) { return await this.hash(value); },
    async verify(value, hash) { calls.verify++; return hash === `fake$${String(value)}`; },
    async check(value, hash) { return await this.verify(value, hash); },
    needsRehash() { calls.needsRehash++; return options.needsRehash === true; },
    capabilities() { return { algorithms: ['fake'], testing: true }; },
  };
  return delegate;
}

export function createTestConfig(users = [], overrides = {}) {
  return merge({
    profile: 'test',
    defaults: { guard: 'web', provider: 'users' },
    context: { enabled: true, global: true, eager: 'credentials', maxGuards: 8, resolutionTimeoutMs: 2_000 },
    guards: {
      web: { driver: 'session', provider: 'users', sessionKey: 'login_web', remember: true, clearInvalidSessionIdentity: true },
      api: { driver: 'token', provider: 'users', repository: true, header: 'authorization', bearerPrefix: 'Bearer ' },
      jwt: { driver: 'jwt', provider: 'users', lookupUser: false, fallbackToPayload: false, verify: { algorithms: ['HS256'] } },
    },
    providers: {
      users: { driver: 'memory', users, idField: 'id', passwordField: 'password_hash', statusField: 'status', activeValue: 'active', lockedAtField: 'locked_at', deletedAtField: 'deleted_at' },
    },
    hashing: { secret: '0123456789abcdef0123456789abcdef', pepper: '', tokenHash: 'hmac-sha256' },
    keys: { masterKey: '0123456789abcdef0123456789abcdef', primaryId: 'test-master-v1', minimumBytes: 32, allowDerived: true },
    credentials: { conflictPolicy: 'reject', maxHeaderBytes: 16 * 1024, maxTokenBytes: 64 * 1024, allowQueryTokens: false },
    pipeline: { enabled: true, deadlineMs: 2_000, rehashOnLogin: false, failClosedDependencies: true },
    atomic: { driver: 'memory', required: true, maxKeys: 10_000 },
    limiter: { enabled: true, driver: 'memory', maxAttempts: 5, decay: '60s', prefix: 'auth:test:' },
    mfa: { enabled: false, store: 'memory', issuer: 'RawNode Test', recoveryCodeCount: 8, totp: { step: 30, digits: 6, window: 1 } },
    passkeys: { enabled: false },
    audit: { enabled: true, required: false, failClosed: false, maxItems: 1_000, maxBytes: 1024 * 1024, overflow: 'drop-new' },
    metrics: { enabled: true, prefix: 'rawnode_auth_test', maxSeries: 128 },
    diagnostics: { enabled: true, failFast: false, throwOnErrors: false },
    security: { allowMemoryProviderInProduction: true, failFast: false },
    studio: { enabled: false, mutations: false, internalRoutes: false, host: '127.0.0.1', port: 0 },
  }, overrides);
}

export function createTestAuth(options = {}) {
  const hasher = options.hasher || createFakeHashDelegate(options.hashOptions);
  const users = options.users || [];
  const config = createTestConfig(users, options.config || {});
  const silentLogger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
  const auth = new AuthManager(config, { hasher, logger: silentLogger, ...(options.deps || {}) });
  return { auth, hasher, config };
}

export function requestContext(options = {}) {
  const session = options.session || new MemoryAuthSession(options.sessionValues || {});
  const req = createAuthTestRequest({ ...options, session });
  const res = options.res || createResponse();
  return { req, request: req, res, response: res, session, tenantId: options.tenantId ?? req.tenantId, teamId: options.teamId ?? req.teamId };
}

export function createResponse() {
  const headers = new Map();
  return {
    statusCode: 200,
    headersSent: false,
    body: null,
    status(code) { this.statusCode = Number(code); return this; },
    json(value) { this.body = value; this.headersSent = true; return value; },
    send(value) { this.body = value; this.headersSent = true; return value; },
    end(value) { this.body = value; this.headersSent = true; return value; },
    redirect(location) { this.statusCode = 302; headers.set('location', location); this.headersSent = true; return location; },
    setHeader(name, value) { headers.set(String(name).toLowerCase(), value); },
    getHeader(name) { return headers.get(String(name).toLowerCase()); },
    append(name, value) { const key = String(name).toLowerCase(); const current = headers.get(key); headers.set(key, current == null ? value : Array.isArray(current) ? [...current, value] : [current, value]); },
    headers,
  };
}

export function user(id, overrides = {}) {
  return { id: String(id), email: `user${id}@example.test`, username: `user${id}`, password_hash: 'fake$password', status: 'active', email_verified_at: new Date(), security_stamp: `stamp-${id}`, ...overrides };
}

function merge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object' && !Array.isArray(output[key])) output[key] = merge(output[key], value);
      else if (value && typeof value === 'object' && !Array.isArray(value)) output[key] = merge(value);
      else output[key] = Array.isArray(value) ? [...value] : value;
    }
  }
  return output;
}
